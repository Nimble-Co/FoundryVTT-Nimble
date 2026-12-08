import { describe, expect, it } from 'vitest';
import { getClassMeta, packFeatureHelpers } from '../../../../tests/fixtures/classProgression.ts';
import { classReportSuite, slug } from '../../../../tests/fixtures/classReportSuite.ts';
import { CHIMERIC_BOON_OPTIONS, REPORT } from '../stormshifter.expect.ts';

/**
 * Integration test for the Stormshifter class progression.
 *
 * Expectations mirror the human-facing test report for this class and are inlined
 * here so the test stays self-contained. The test drives the REAL feature resolver
 * via the shared harness and asserts the resolver grants exactly what the report
 * claims across character creation (level 1) and leveling 2 -> 20.
 *
 * Findings surfaced by this test (see the "report reconciliation" describe block):
 * 1. The report frames "Direbeast Form" and "Expert Shifter" as #708 option-driven
 *    features. In the actual data both have empty `levelUpOptions`, so the resolver
 *    treats them as plain multi-level auto-grant progression features. They surface
 *    in `newAutoGrants`, never in `optionFeatureNames`.
 * 2. The Direbeast Form / Chimeric Boon pools DO resolve — as DIRECT selection
 *    groups. The pool features carry `class: "stormshifter"`, so they are indexed
 *    under the class identifier and their singular `group` field ("direbeast-form"
 *    / "chimeric-boon") becomes the selection-group key. The class definition's
 *    plural `groupIdentifiers` ("direbeast-forms" / "chimeric-boons") are never
 *    consulted for these features, so the singular/plural mismatch is harmless here.
 */

const CLASS_ID = 'stormshifter';

const suite = classReportSuite({
	className: 'Stormshifter',
	classId: CLASS_ID,
	report: REPORT,
	optionDrivenPools: false,
});
const { summaries } = suite;

suite.creation();

suite.subclass();

suite.integrity();

suite.autoGrantUnion();

suite.asiSchedule();

suite.selectionPools(() => {
	it('resolves the Direbeast Form pool as a direct selection group at first unlock (level 2)', () => {
		const summary = summaries[1];
		const pool = summary.offeredGroups[slug('Direbeast Form')];
		expect(pool).toBeDefined();
		expect(pool.selectionCount).toBe(1);
		expect(pool.options).toEqual(['Fearsome Beast']);
	});

	it('offers a distinct Direbeast Form option at each of levels 2, 3, 5', () => {
		expect(summaries[1].offeredGroups[slug('Direbeast Form')]?.options).toEqual(['Fearsome Beast']);
		expect(summaries[2].offeredGroups[slug('Direbeast Form')]?.options).toEqual([
			'Beast of the Pack',
		]);
		expect(summaries[4].offeredGroups[slug('Direbeast Form')]?.options).toEqual([
			'Beast of Nightmares',
		]);
	});

	it('offers the full Chimeric Boon option list and requires two picks at first unlock (level 6)', () => {
		const summary = summaries[5];
		const pool = summary.offeredGroups[slug('Chimeric Boon')];
		expect(pool).toBeDefined();
		expect(pool.selectionCount).toBe(2);
		expect([...pool.options].sort()).toEqual([...CHIMERIC_BOON_OPTIONS()].sort());
	});

	it('re-offers the Chimeric Boon pool (single pick) at levels 9, 12, 17', () => {
		for (const lvl of [9, 12, 17]) {
			const pool = summaries[lvl - 1].offeredGroups[slug('Chimeric Boon')];
			expect(pool, `Chimeric Boon @ L${lvl}`).toBeDefined();
			expect(pool.selectionCount, `Chimeric Boon count @ L${lvl}`).toBe(1);
		}
	});
});

describe('Stormshifter report reconciliation (findings)', () => {
	// FINDING: The task/report frame "Direbeast Form" and "Expert Shifter" as #708
	// option-driven features. In the data both have empty `levelUpOptions`, so the
	// resolver never surfaces them through an option picker.
	it('never surfaces any #708 option-feature picker (Direbeast Form / Expert Shifter are plain auto-grants)', () => {
		for (const s of summaries) {
			expect(s.optionFeatureNames, `option features @ L${s.level}`).toEqual([]);
		}
	});

	// FINDING: The Direbeast Form / Chimeric Boon pools resolve despite the class's
	// plural `groupIdentifiers` because the pool features carry `class: "stormshifter"`.
	it('resolves the form/boon pools via the class identifier, not the plural groupIdentifiers', () => {
		const meta = getClassMeta(CLASS_ID);
		// Class definition uses the PLURAL group ids...
		expect(meta.groupIdentifiers).toContain('direbeast-forms');
		expect(meta.groupIdentifiers).toContain('chimeric-boons');
		// ...but the resolver still exposes the SINGULAR-keyed selection groups.
		expect(summaries[1].offeredGroups).toHaveProperty('direbeast-form');
		expect(summaries[5].offeredGroups).toHaveProperty('chimeric-boon');
	});
});

describe('Stormshifter - pack data', () => {
	const { feature, rulesOf } = packFeatureHelpers(CLASS_ID);

	describe('Stormborn (1)', () => {
		it('ships exactly five rules', () => {
			expect(feature('Stormborn (1)').system.rules).toHaveLength(5);
		});

		it('halves lightning damage', () => {
			const reductions = rulesOf('Stormborn (1)', 'damageReduction');
			expect(reductions).toHaveLength(1);
			const [rule] = reductions;
			expect(rule.disabled).toBe(false);
			expect(rule.priority).toBe(1);
			expect(rule.label).toBe('Stormborn');
			expect(rule.predicate).toEqual({});
			expect(rule.mode).toBe('half');
			expect(rule.value).toBe('1');
			expect(rule.identifier).toBe('');
			expect(rule.damageTypes).toEqual(['lightning']);
		});

		it('ships one pool of one use that refreshes on a Safe Rest, off the resource bar', () => {
			const pools = rulesOf('Stormborn (1)', 'chargePool');
			expect(pools).toHaveLength(1);
			const [pool] = pools;
			expect(pool.disabled).toBe(false);
			expect(pool.priority).toBe(1);
			expect(pool.identifier).toBe('stormborn-uses');
			expect(pool.label).toBe('Stormborn (1/Safe Rest)');
			expect(pool.scope).toBe('item');
			expect(pool.max).toBe('1');
			expect(pool.initial).toBe('max');
			expect(pool.dieSize).toBeNull();
			expect(pool.hidden).toBe(false);
			expect(pool.showAsResource).toBe(false);
			expect(pool.recoveries).toEqual([{ trigger: 'safeRest', mode: 'refresh', value: '1' }]);
		});

		it('ships a consumer that spends one charge from that pool', () => {
			const consumers = rulesOf('Stormborn (1)', 'chargeConsumer');
			expect(consumers).toHaveLength(1);
			const [consumer] = consumers;
			expect(consumer.disabled).toBe(false);
			expect(consumer.priority).toBe(2);
			expect(consumer.predicate).toEqual({});
			expect(consumer.identifier).toBe('');
			expect(consumer.poolIdentifier).toBe('stormborn-uses');
			expect(consumer.poolScope).toBe('item');
			expect(consumer.costMode).toBe('fixed');
			expect(consumer.cost).toBe('1');
			expect(consumer.maxCost).toBe('');
		});

		it('offers the advantage on Naturecraft checks and on the STR save that holds concentration', () => {
			const rules = rulesOf('Stormborn (1)', 'situationalRollMode');
			expect(rules).toHaveLength(2);
			for (const rule of rules) {
				expect(rule.disabled).toBe(false);
				expect(rule.priority).toBe(1);
				expect(rule.predicate).toEqual({});
				expect(rule.value).toBe(1);
			}
			const byType = Object.fromEntries(rules.map((rule) => [rule.checkType, rule]));
			expect(byType.skillCheck.label).toBe('Using Stormborn (1/Safe Rest)');
			expect(byType.skillCheck.skills).toEqual(['naturecraft']);
			expect(byType.skillCheck.saves).toEqual([]);
			expect(byType.savingThrow.label).toBe('Using Stormborn to hold Concentration (1/Safe Rest)');
			expect(byType.savingThrow.saves).toEqual(['strength']);
			expect(byType.savingThrow.skills).toEqual([]);
		});
	});

	describe('Deepening Study', () => {
		it('asks for one school, Ice or Radiant, for its cantrips and tier 1 spells', () => {
			const choices = rulesOf('Deepening Study', 'grantSpells').filter(
				(rule) => rule.mode === 'selectSchool',
			);
			expect(choices).toEqual([
				expect.objectContaining({
					schools: ['ice', 'radiant'],
					tiers: [0, 1],
					count: 1,
					predicate: { level: { min: 3 } },
				}),
			]);
		});
	});

	describe('Stormcaller', () => {
		it('asks for a utility spell from each known school at levels 4 and 7', () => {
			const picks = rulesOf('Stormcaller', 'grantSpells');
			expect(picks.map((rule) => rule.predicate.level.min)).toEqual([4, 7]);
			for (const rule of picks) {
				expect(rule).toMatchObject({
					mode: 'selectSpell',
					schools: ['known'],
					tiers: [0],
					count: 1,
					utilityOnly: true,
				});
			}
		});
	});
});
