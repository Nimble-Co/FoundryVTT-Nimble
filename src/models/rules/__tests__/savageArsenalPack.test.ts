import { describe, expect, it } from 'vitest';
import { packRuleFailures, readItem, rulesOfType } from '../../../../tests/fixtures/packContent.js';

const ARSENAL = 'packs/classFeatures/core/berserker/savage-arsenal';

describe('Deathless Rage', () => {
	const feature = readItem(`${ARSENAL}/deathless-rage.json`);

	it('ships valid rules', async () => {
		expect(await packRuleFailures(feature)).toEqual([]);
	});

	it('costs 1 Wound, taken before the action is given', () => {
		expect(rulesOfType(feature.system.rules, 'resourceCost')).toEqual([
			expect.objectContaining({
				kind: 'wounds',
				spendMode: 'fixed',
				amount: '1',
				beyond: 'notAllowed',
			}),
		]);
	});

	it('has no card steps, so no Wound step and no manual reminder', () => {
		expect(feature.system.activation.effects).toEqual([]);
	});

	it('gives the user 1 action now', () => {
		expect(rulesOfType(feature.system.rules, 'actionDelta')).toEqual([
			expect.objectContaining({
				value: '1',
				timing: 'now',
				target: 'self',
				borrowFromNextTurn: false,
			}),
		]);
	});

	it('spends its use, which comes back on each turn', () => {
		const [pool] = rulesOfType(feature.system.rules, 'chargePool');
		const [consumer] = rulesOfType(feature.system.rules, 'chargeConsumer');
		expect(consumer).toMatchObject({ poolIdentifier: pool?.identifier, cost: '1' });
		expect(pool).toMatchObject({
			max: '1',
			recoveries: expect.arrayContaining([expect.objectContaining({ trigger: 'onAnyTurnStart' })]),
		});
	});

	it('has only the book text as its description', () => {
		expect(feature.system.description).toBe(
			'<p>(1/turn) While Dying, you may suffer 1 Wound to gain 1 action.</p>',
		);
	});
});

describe('Eager for Battle', () => {
	const feature = readItem(`${ARSENAL}/eager-for-battle.json`);
	const [pool] = rulesOfType(feature.system.rules, 'chargePool');

	it('ships valid rules', async () => {
		expect(await packRuleFailures(feature)).toEqual([]);
	});

	it('keeps advantage on Initiative', () => {
		expect(rulesOfType(feature.system.rules, 'initiativeRollMode')).toHaveLength(1);
	});

	it('gives a move of 2×DEX spaces at the start of a turn, limited by its charge', () => {
		expect(rulesOfType(feature.system.rules, 'freeMove')).toEqual([
			expect.objectContaining({
				trigger: 'onTurnStart',
				distance: '2 * @dexterity',
				recipient: 'self',
				ignoresDifficultTerrain: false,
				chargePoolIdentifier: pool?.identifier,
			}),
		]);
		expect(pool).toMatchObject({ max: '1', initial: 'max', hidden: true });
	});

	// A refill during a combat can land after turn 1 and give the move on a later turn.
	it('gets its charge back only when an encounter ends', () => {
		expect(pool?.recoveries).toEqual([{ trigger: 'encounterEnd', mode: 'refresh', value: '1' }]);
	});

	it('has no Initiative message for the same move', () => {
		expect(rulesOfType(feature.system.rules, 'initiativeMessage')).toEqual([]);
	});
});
