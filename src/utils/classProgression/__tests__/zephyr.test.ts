import { describe, expect, it } from 'vitest';
import { packFeatureHelpers } from '../../../../tests/fixtures/classProgression.ts';
import { classReportSuite, slug } from '../../../../tests/fixtures/classReportSuite.ts';
import { MARTIAL_ARTS_ABILITY_OPTIONS, REPORT } from '../zephyr.expect.ts';

/**
 * Integration test for the Zephyr class progression.
 *
 * Expectations mirror the human-facing test report for this class and are inlined
 * here so the test stays self-contained. The test drives the REAL feature resolver
 * via the shared harness and asserts the resolver grants exactly what the report
 * claims across character creation (level 1) and leveling 2 -> 20.
 *
 * Zephyr's signature #708 feature is "Martial Arts Ability": a recurring option
 * feature (levels 4/6/8/10/12/14/16/18) that presents the `martial-arts-ability`
 * selection pool each time. Level 17 is reported as ASI-only (no feature grants).
 */

const CLASS_ID = 'zephyr';

const suite = classReportSuite({
	className: 'Zephyr',
	classId: CLASS_ID,
	report: REPORT,
});
const { summaries } = suite;

suite.creation();

suite.subclass();

suite.integrity();

suite.autoGrantUnion();

suite.asiSchedule(() => {
	it('makes level 17 an ASI-only level with no feature grants or pools', () => {
		const l17 = summaries[16];
		expect(l17.level).toBe(17);
		expect(l17.asi).toBe('secondary');
		expect(l17.newAutoGrants).toEqual([]);
		expect(l17.optionFeatureNames).toEqual([]);
		expect(Object.keys(l17.offeredGroups)).toEqual([]);
	});
});

suite.selectionPools(() => {
	it('offers the full Martial Arts Ability option list when it is first unlocked (level 4)', () => {
		const summary = summaries[3];
		const pool = summary.offeredGroups[slug('Martial Arts Ability')];
		expect(pool).toBeDefined();
		expect(pool.selectionCount).toBe(1);
		expect([...pool.options].sort()).toEqual([...MARTIAL_ARTS_ABILITY_OPTIONS()].sort());
	});

	it('resolves the Martial Arts Ability pool at every level it is offered', () => {
		const expectedLevels = [4, 6, 8, 10, 12, 14, 16, 18];
		for (const level of expectedLevels) {
			const summary = summaries[level - 1];
			expect(summary.optionFeatureNames, `option feature @ L${level}`).toContain(
				'Martial Arts Ability',
			);
			expect(summary.offeredGroups[slug('Martial Arts Ability')], `pool @ L${level}`).toBeDefined();
		}
	});
});

describe('Zephyr - pack data', () => {
	const { feature, rulesOf, costOf } = packFeatureHelpers(CLASS_ID);

	describe('Swift Fists', () => {
		it('ships one unarmed damage rule of 1d4 plus STR', () => {
			const rules = rulesOf('Swift Fists', 'unarmedDamage');
			expect(rules).toHaveLength(1);
			const [rule] = rules;
			expect(rule.disabled).toBe(false);
			expect(rule.label).toBe('Swift Fists');
			expect(rule.predicate).toEqual({});
			expect(rule.priority).toBe(1);
			expect(rule.value).toBe('1d4 + @abilities.strength.mod');
		});

		it('names the damage in its description', () => {
			expect(feature('Swift Fists').system.description).toBe(
				'<p>Your unarmed strikes are not subject to disadvantage imposed by Rushed Attacks (see @UUID[Compendium.nimble.nimble-rules.JournalEntry.7oaOqkg5Sp05mR2s.JournalEntryPage.88BfZWt1WsX6hQd0]{pg. 13 of the Core Rules}), and their damage is 1d4+STR.</p>',
			);
		});
	});

	describe('Quickstrike', () => {
		it('ships one free Unarmed Strike line for the Zephyr when they Interpose', () => {
			expect(rulesOf('Quickstrike', 'actionDelta')).toHaveLength(0);
			const grants = rulesOf('Quickstrike', 'grantActivation');
			expect(grants).toHaveLength(1);
			const [grant] = grants;
			expect(grant.disabled).toBe(false);
			expect(grant.predicate).toEqual({});
			expect(grant.trigger).toBe('onInterpose');
			expect(grant.weaponKind).toBe('unarmed');
			expect(grant.free).toBe(true);
			expect(grant.spendsReaction).toBe(false);
			expect(grant.ignoresRushed).toBe(false);
		});

		it('has no activation cost of its own', () => {
			const cost = costOf('Quickstrike');
			expect(cost.type).toBe('none');
			expect(cost.isReaction).toBe(false);
		});
	});

	describe('Ethereal Projection', () => {
		it('ships one pool of one use that refreshes on a Safe Rest, off the resource bar', () => {
			const pools = rulesOf('Ethereal Projection', 'chargePool');
			expect(pools).toHaveLength(1);
			const [pool] = pools;
			expect(pool.disabled).toBe(false);
			expect(pool.priority).toBe(1);
			expect(pool.identifier).toBe('ethereal-projection-uses');
			expect(pool.label).toBe('Ethereal Projection (1/Safe Rest)');
			expect(pool.scope).toBe('item');
			expect(pool.dieSize).toBeNull();
			expect(pool.max).toBe('1');
			expect(pool.initial).toBe('max');
			expect(pool.hidden).toBe(false);
			expect(pool.showAsResource).toBe(false);
			expect(pool.recoveries).toEqual([{ trigger: 'safeRest', mode: 'refresh', value: '1' }]);
		});

		it('ships a consumer that spends one charge from that pool', () => {
			const consumers = rulesOf('Ethereal Projection', 'chargeConsumer');
			expect(consumers).toHaveLength(1);
			const [consumer] = consumers;
			expect(consumer.disabled).toBe(false);
			expect(consumer.priority).toBe(2);
			expect(consumer.maxCost).toBe('');
			expect(consumer.poolIdentifier).toBe('ethereal-projection-uses');
			expect(consumer.poolScope).toBe('item');
			expect(consumer.costMode).toBe('fixed');
			expect(consumer.cost).toBe('1');
		});
	});

	describe('Martial Arts Ability', () => {
		it('ships a description that lists every pick up to level 18', () => {
			expect(feature('Martial Arts Ability').system.description).toBe(
				'<p>Choose a Martial Arts Ability.</p><hr><p>Level 6: Choose a 2nd Martial Arts Ability.</p><p>Level 8: Choose a 3rd Martial Arts Ability.</p><p>Level 10: Choose a 4th Martial Arts Ability.</p><p>Level 12: Choose a 5th Martial Arts Ability.</p><p>Level 14: Choose a 6th Martial Arts Ability.</p><p>Level 16: Choose a 7th Martial Arts Ability.</p><p>Level 18: Choose an 8th Martial Arts Ability.</p>',
			);
		});
	});
});
