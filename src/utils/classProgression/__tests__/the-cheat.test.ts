import { describe, expect, it } from 'vitest';
import { packFeatureHelpers } from '../../../../tests/fixtures/classProgression.ts';
import { classReportSuite, slug } from '../../../../tests/fixtures/classReportSuite.ts';
import { REPORT, UNDERHANDED_ABILITIES_OPTIONS } from '../the-cheat.expect.ts';

/**
 * Integration test for The Cheat class progression.
 *
 * Expectations mirror the human-facing test report for this class and are inlined
 * here so the test stays self-contained. The test drives the REAL feature resolver
 * via the shared harness and asserts the resolver grants exactly what the report
 * claims across character creation (level 1) and leveling 2 -> 20.
 *
 * Notable shapes for The Cheat:
 * - "Sneak Attack" is a scaling feature listed by the report at levels
 *   1, 3, 7, 9, 11, 15, 17 but is auto-granted ONCE (owned-forwarding). We assert
 *   it surfaces in `newAutoGrants` exactly once and never double-grants.
 * - "Underhanded Abilities" is a #708 option feature: it is granted once but
 *   presents the `underhanded-abilities` picker at every applicable level
 *   (4, 6, 8, 10, 12, 14, 16, 18). It surfaces via `optionFeatureNames` and its
 *   pool via `offeredGroups`, not as a plain auto-grant.
 */

const CLASS_ID = 'the-cheat';

/** Levels the report claims re-list "Sneak Attack" (a single scaling feature). */
const SNEAK_ATTACK_REPORT_LEVELS = [1, 3, 7, 9, 11, 15, 17];

const suite = classReportSuite({
	className: 'The Cheat',
	classId: CLASS_ID,
	report: REPORT,
});
const { summaries } = suite;

suite.creation();

suite.subclass();

suite.integrity();

describe('The Cheat scaling "Sneak Attack" (owned-forwarding)', () => {
	it('auto-grants "Sneak Attack" exactly once despite being reported at many levels', () => {
		expect(SNEAK_ATTACK_REPORT_LEVELS.length).toBeGreaterThan(1);
		const grantLevels = summaries
			.filter((s) => s.newAutoGrants.includes('Sneak Attack'))
			.map((s) => s.level);
		expect(grantLevels).toEqual([1]);
	});
});

suite.autoGrantUnion();

suite.asiSchedule();

suite.selectionPools(() => {
	it('offers the full Underhanded Abilities option list when it is first unlocked (level 4)', () => {
		const summary = summaries[3];
		const pool = summary.offeredGroups[slug('Underhanded Abilities')];
		expect(pool).toBeDefined();
		expect(pool.selectionCount).toBe(1);
		expect([...pool.options].sort()).toEqual([...UNDERHANDED_ABILITIES_OPTIONS()].sort());
	});

	it('re-offers the Underhanded Abilities picker at every applicable level (4-18 even)', () => {
		const expectedLevels = [4, 6, 8, 10, 12, 14, 16, 18];
		const actualLevels = summaries
			.filter((s) => s.optionFeatureNames.includes('Underhanded Abilities'))
			.map((s) => s.level);
		expect(actualLevels).toEqual(expectedLevels);
	});
});

describe('The Cheat - pack data', () => {
	const { feature, rulesOf, effectsOf } = packFeatureHelpers(CLASS_ID);

	describe('Cheat!', () => {
		it('ships one favourable skill-check roll-mode rule for games, competitions and wagers', () => {
			const rules = rulesOf('Cheat!', 'situationalRollMode');
			expect(rules).toHaveLength(1);
			const [rule] = rules;
			expect(rule.label).toBe('Playing a game, competing, or placing a wager');
			expect(rule.checkType).toBe('skillCheck');
			expect(rule.value).toBe(1);
			expect(rule.skills).toEqual(['all']);
			expect(rule.saves).toEqual([]);
			expect(rule.abilities).toEqual([]);
			expect(rule.disabled).toBe(false);
		});

		it('ships a charge pool for the skill check, which refreshes on a Safe Rest', () => {
			const pools = rulesOf('Cheat!', 'chargePool');
			expect(pools.map((pool) => pool.identifier)).toEqual([
				'cheat-free-move-or-hide',
				'cheat-skill-check',
			]);
			expect(pools[1].recoveries).toEqual([{ trigger: 'safeRest', mode: 'refresh', value: '1' }]);
		});

		it('ships a charge pool that refreshes each round and again when the encounter ends', () => {
			const [pool] = rulesOf('Cheat!', 'chargePool');
			expect(pool.identifier).toBe('cheat-free-move-or-hide');
			expect(pool.scope).toBe('item');
			expect(pool.max).toBe('1');
			expect(pool.initial).toBe('max');
			expect(pool.hidden).toBe(true);
			expect(pool.disabled).toBe(false);
			expect(pool.recoveries).toEqual([
				{ trigger: 'onTurnStart', mode: 'refresh', value: '1' },
				{ trigger: 'encounterEnd', mode: 'refresh', value: '1' },
			]);
		});

		it('ships a consumer that spends one charge from that pool', () => {
			const consumers = rulesOf('Cheat!', 'chargeConsumer');
			expect(consumers).toHaveLength(1);
			const [consumer] = consumers;
			expect(consumer.poolIdentifier).toBe('cheat-free-move-or-hide');
			expect(consumer.poolScope).toBe('item');
			expect(consumer.costMode).toBe('fixed');
			expect(consumer.cost).toBe('1');
			expect(consumer.disabled).toBe(false);
		});

		it('ships one action delta that gives the Cheat 1 action now', () => {
			const deltas = rulesOf('Cheat!', 'actionDelta');
			expect(deltas).toHaveLength(1);
			const [delta] = deltas;
			expect(delta.target).toBe('self');
			expect(delta.value).toBe('1');
			expect(delta.timing).toBe('now');
			expect(delta.borrowFromNextTurn).toBe(false);
			expect(delta.disabled).toBe(false);
		});

		it('ships a reminder for the action limit', () => {
			const notes = effectsOf('Cheat!', 'note');
			expect(notes.map((note) => [note.noteType, note.text])).toEqual([
				['reminder', 'Spend the extra action on a Move or a Hide only.'],
			]);
		});
	});

	describe('Sweet Talk', () => {
		it('ships two influence roll-mode rules, one favourable and one not', () => {
			const rules = rulesOf('Sweet Talk', 'situationalRollMode');
			expect(rules).toHaveLength(2);
			for (const rule of rules) {
				expect(rule.checkType).toBe('skillCheck');
				expect(rule.skills).toEqual(['influence']);
				expect(rule.disabled).toBe(false);
			}
			expect(rules.map((rule) => rule.value).sort((a, b) => a - b)).toEqual([-1, 1]);
			const byValue = Object.fromEntries(rules.map((rule) => [rule.value, rule.label]));
			expect(byValue[1]).toBe(
				'An NPC you have just met (until you fail a check with them or meet again)',
			);
			expect(byValue[-1]).toBe(
				'An NPC you already Sweet Talked (until you get back on their good side)',
			);
		});
	});

	describe('Underhanded Abilities', () => {
		it('ships a description that lists every pick up to level 18', () => {
			const description = feature('Underhanded Abilities').system.description;
			expect(description).toBe(
				'<p>Choose an Underhanded Ability.</p><hr><p>Level 6: Choose a 2nd Underhanded Ability.</p><p>Level 8: Choose a 3rd Underhanded Ability.</p><p>Level 10: Choose a 4th Underhanded Ability.</p><p>Level 12: Choose a 5th Underhanded Ability.</p><p>Level 14: Choose a 6th Underhanded Ability.</p><p>Level 16: Choose a 7th Underhanded Ability.</p><p>Level 18: Choose an 8th Underhanded Ability.</p>',
			);
		});
	});
});
