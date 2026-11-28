import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import lifebindingSpirit from '../../../../packs/spells/core/radiant/lifebinding-spirit.json';
import {
	buildRealIndex,
	getClassMeta,
	packFeatureHelpers,
	resolveLevel,
	restoreMocks,
	simulateProgression,
} from '../../../../tests/fixtures/classProgression.ts';
import type { ClassMeta, LevelSummary } from '../../../../tests/fixtures/classProgression.types.ts';
import type { ClassFeatureIndex } from '../getClassFeatures.ts';
import { REPORT, SACRED_GRACE_OPTIONS } from '../shepherd.expect.ts';

/**
 * Integration test for the Shepherd class.
 *
 * Drives the REAL feature resolver against the on-disk compendium and checks the
 * grants/pools/ASI/caster data against the human-facing expectation report.
 *
 * Notable data shape: every Shepherd feature carries `class: "shepherd"`, so the
 * resolver indexes them by class identifier. That means the known
 * `groupIdentifiers: ["...","sacred-graces"]` (plural) vs feature `group:
 * "sacred-grace"` (singular) mismatch never blocks resolution — the sacred-grace
 * pool is reached through the class key and the #708 "Sacred Graces" option
 * feature, not through the plural group identifier. See the dedicated test below.
 */

const CLASS_ID = 'shepherd';

// Feature `group` slug for the sacred-grace pool (singular — matches feature data).
const SACRED_GRACE_GROUP = 'sacred-grace';

const ABBREV: Record<string, string> = {
	strength: 'STR',
	dexterity: 'DEX',
	constitution: 'CON',
	intelligence: 'INT',
	wisdom: 'WIS',
	will: 'WILL',
	charisma: 'CHA',
};

function slug(group: string): string {
	return group.toLowerCase().replace(/\s+/g, '-');
}

let index: ClassFeatureIndex;
let meta: ClassMeta;
let summaries: LevelSummary[];

beforeAll(async () => {
	index = await buildRealIndex();
	meta = getClassMeta(CLASS_ID);
	summaries = await simulateProgression(index, CLASS_ID);
});

afterAll(() => {
	restoreMocks();
});

describe('Shepherd — creation (level 1) & class metadata', () => {
	it('matches identity, hit die, starting HP, key abilities, saves, and gear', () => {
		expect(meta.name).toBe(REPORT.name);
		expect(meta.identifier).toBe(REPORT.id);
		expect(meta.hitDieSize).toBe(REPORT.hitDie);
		expect(meta.startingHp).toBe(REPORT.startingHp);
		expect(meta.keyAbilityScores.map((a) => ABBREV[a])).toEqual(REPORT.keyAbilities);
		expect(ABBREV[meta.savingThrows.advantage]).toBe(REPORT.savingThrows.adv);
		expect(ABBREV[meta.savingThrows.disadvantage]).toBe(REPORT.savingThrows.dis);
		expect(meta.startingGear).toEqual(REPORT.startingGear);
	});

	it('is a caster with the reported mana formula', () => {
		expect(meta.caster).toBe(true);
		expect(meta.manaFormula).toBe(REPORT.manaFormula);
	});

	it('auto-grants exactly the reported level-1 features and offers no pools', () => {
		const l1 = summaries[0];
		expect(l1.level).toBe(1);
		expect([...l1.newAutoGrants].sort()).toEqual([...REPORT.levels[0].auto].sort());
		expect(l1.optionFeatureNames).toEqual([]);
		expect(Object.keys(l1.offeredGroups)).toEqual([]);
		expect(l1.asi).toBeNull();
	});
});

describe('Shepherd — subclass metadata (scope-limited)', () => {
	it('selects a subclass at the reported level with the reported number of subclasses', () => {
		expect(meta.subclassSelectLevel).toBe(REPORT.subclassSelectLevel);
		expect(meta.subclassGroups.length).toBe(REPORT.subclasses.length);
	});

	it('flags exactly one subclass-select level in the progression', () => {
		const flagged = summaries.filter((s) => s.isSubclassSelectLevel).map((s) => s.level);
		expect(flagged).toEqual([REPORT.subclassSelectLevel]);
	});
});

describe('Shepherd — per-level auto grants, option features, pools, and ASI (2→20)', () => {
	for (const rl of REPORT.levels) {
		it(`level ${rl.level}`, () => {
			const s = summaries[rl.level - 1];
			expect(s.level).toBe(rl.level);

			// ASI matches the report exactly.
			expect(s.asi).toBe(rl.asi);

			// Everything newly granted (auto) or surfaced as a #708 option feature at
			// this level must be listed in the report's `auto` for this level.
			for (const name of [...s.newAutoGrants, ...s.optionFeatureNames]) {
				expect(rl.auto).toContain(name);
			}

			// Offered non-subclass pools must correspond exactly to the report's pools
			// (subclass groups are out of scope and never surface as pools).
			const expectedKeys = rl.pools.map((p) => slug(p.group)).sort();
			expect(Object.keys(s.offeredGroups).sort()).toEqual(expectedKeys);

			for (const pool of rl.pools) {
				const key = slug(pool.group);
				const offered = s.offeredGroups[key];
				expect(offered, `pool ${key} missing at level ${rl.level}`).toBeDefined();
				expect(offered.selectionCount).toBeGreaterThanOrEqual(1);
				// Enough options to satisfy the required selection count (too few = real bug).
				expect(offered.options.length).toBeGreaterThanOrEqual(offered.selectionCount);
				// Every offered option is a known option from the report.
				for (const opt of offered.options) expect(pool.options).toContain(opt);
			}
		});
	}
});

describe('Shepherd — sacred-grace pool resolution (singular/plural groupIdentifier check)', () => {
	it('documents that groupIdentifiers uses the plural "sacred-graces" while features use singular "sacred-grace"', () => {
		expect(meta.groupIdentifiers).toContain('sacred-graces');
	});

	it('resolves the pool fully at level 5 despite the mismatch (features carry class:shepherd)', () => {
		const l5 = summaries[4];
		const offered = l5.offeredGroups[SACRED_GRACE_GROUP];
		expect(offered, 'sacred-grace pool did not resolve at level 5').toBeDefined();
		// Nothing owned yet at first offering: all eight graces are available.
		expect([...offered.options].sort()).toEqual([...SACRED_GRACE_OPTIONS].sort());
		expect(offered.selectionCount).toBeGreaterThanOrEqual(1);
		// The plural group identifier is NOT the key the pool resolves under.
		expect(l5.offeredGroups['sacred-graces']).toBeUndefined();
	});

	it('re-offers the pool at levels 9 and 13 (remaining, unowned graces)', () => {
		for (const level of [9, 13]) {
			const offered = summaries[level - 1].offeredGroups[SACRED_GRACE_GROUP];
			expect(offered, `sacred-grace pool did not resolve at level ${level}`).toBeDefined();
			expect(offered.options.length).toBeGreaterThan(0);
			for (const opt of offered.options) expect(SACRED_GRACE_OPTIONS).toContain(opt);
		}
	});

	it('presents the pool through the #708 "Sacred Graces" option feature, not a direct selection group', async () => {
		const raw = await resolveLevel(index, CLASS_ID, 5);
		expect(raw.optionFeatures.map((f) => f.name)).toContain('Sacred Graces');
		// The pool is covered by the option picker, so it must NOT also appear as a
		// direct selection group (that would duplicate the list).
		expect(raw.selectionGroups.has(SACRED_GRACE_GROUP)).toBe(false);
		expect(raw.selectionGroups.has('sacred-graces')).toBe(false);
	});
});

describe('Shepherd — sacred-grace selection counts', () => {
	// Rulebook: "Choose 2 Sacred Graces" at level 5, then a 3rd at 9 and a 4th at 13.
	const GRACE_LEVELS = [5, 9, 13];
	const EXPECTED_COUNT: Record<number, number> = { 5: 2, 9: 1, 13: 1 };

	for (const level of GRACE_LEVELS) {
		it(`level ${level}: offers ${EXPECTED_COUNT[level]} pick(s) from the pool`, () => {
			const offered = summaries[level - 1].offeredGroups[SACRED_GRACE_GROUP];
			expect(offered, `sacred-grace pool did not resolve at level ${level}`).toBeDefined();
			expect(offered.selectionCount).toBe(EXPECTED_COUNT[level]);
			expect(offered.options.length).toBeGreaterThanOrEqual(offered.selectionCount);
		});
	}

	it('grants four graces in total across the progression', () => {
		const total = GRACE_LEVELS.reduce(
			(sum, level) => sum + summaries[level - 1].offeredGroups[SACRED_GRACE_GROUP].selectionCount,
			0,
		);
		expect(total).toBe(4);
	});
});

describe('Shepherd — data integrity across the full progression', () => {
	it('produces exactly 20 level summaries', () => {
		expect(summaries).toHaveLength(20);
		expect(summaries.map((s) => s.level)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
	});

	it('never auto-grants the same feature twice', () => {
		const granted: string[] = [];
		for (const s of summaries) granted.push(...s.newAutoGrants);
		expect(new Set(granted).size).toBe(granted.length);
	});

	it('every offered pool always has at least as many options as its selection count', () => {
		for (const s of summaries) {
			for (const [group, pool] of Object.entries(s.offeredGroups)) {
				expect(
					pool.options.length,
					`group ${group} at level ${s.level} has too few options`,
				).toBeGreaterThanOrEqual(pool.selectionCount);
			}
		}
	});

	it('the union of real grants (auto ∪ option-features) equals the union of reported auto features', () => {
		const real = new Set<string>();
		for (const s of summaries) {
			for (const n of s.newAutoGrants) real.add(n);
			for (const n of s.optionFeatureNames) real.add(n);
		}
		const reported = new Set<string>();
		for (const rl of REPORT.levels) for (const n of rl.auto) reported.add(n);
		expect([...real].sort()).toEqual([...reported].sort());
	});
});

/**
 * Asserts the shipped compendium data itself, the way
 * `CharacterCreationDialog.test.ts` asserts the background packs: a wrong scope,
 * a dropped recovery or a re-authored identifier fails here instead of shipping
 * a pool the sheet never refills.
 */
describe('Shepherd — shipped pack data', () => {
	const { feature: packFeature } = packFeatureHelpers(CLASS_ID);

	function packRules(name: string): Record<string, unknown>[] {
		return (packFeature(name).system.rules ?? []) as Record<string, unknown>[];
	}

	function searingLightRules(type: string): Record<string, unknown>[] {
		return packRules('Searing Light').filter((rule) => rule.type === type);
	}

	// The uses are a character resource, not a per-item one: subclass features and
	// graces spend and regain them, so the pool has to live on the actor.
	it('ships one actor-scope Searing Light charge pool sized by WIL', () => {
		const pools = searingLightRules('chargePool');

		expect(pools).toHaveLength(1);
		expect(pools[0]).toEqual(
			expect.objectContaining({
				identifier: 'searing-light',
				scope: 'actor',
				max: 'max(@will, 0)',
				disabled: false,
			}),
		);
	});

	it('gives Searing Light the searing-light identifier', () => {
		expect(packFeature('Searing Light').system.identifier).toBe('searing-light');
	});

	it('gives Searing Light Reach 6', () => {
		expect(packFeature('Searing Light').system.activation?.targets).toMatchObject({
			attackType: 'reach',
			distance: 6,
		});
	});

	it('refreshes the Searing Light pool on a Safe Rest', () => {
		const [pool] = searingLightRules('chargePool');

		expect(pool?.recoveries).toEqual([
			expect.objectContaining({ trigger: 'safeRest', mode: 'refresh' }),
		]);
	});

	it('spends one charge from that pool each time Searing Light is used', () => {
		const consumers = searingLightRules('chargeConsumer');

		expect(consumers).toHaveLength(1);
		expect(consumers[0]).toEqual(
			expect.objectContaining({
				poolIdentifier: 'searing-light',
				poolScope: 'actor',
				cost: '1',
				disabled: false,
			}),
		);
	});

	it('gives Sacred Graces a description', () => {
		expect(String(packFeature('Sacred Graces').system.description ?? '').trim()).not.toBe('');
	});

	// Lifebinding Spirit has no material cost in the rulebook.
	it('asks for no material component to cast Lifebinding Spirit', () => {
		expect(lifebindingSpirit.system.activation.cost.details).toBe('');
	});
});
