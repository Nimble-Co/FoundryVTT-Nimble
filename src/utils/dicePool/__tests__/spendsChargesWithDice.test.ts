import { describe, expect, it } from 'vitest';
import { spendsChargesWithDice } from '../spendsChargesWithDice.js';

const itemWith = (...rules: object[]) => ({
	system: { activation: { effects: [] } },
	rules: new Map(
		[
			{ type: 'chargeConsumer' },
			{ type: 'diceConsumer', providesSpendFlow: () => true },
			...rules,
		].map((rule, index) => [String(index), rule]),
	),
});

describe('spendsChargesWithDice', () => {
	it('is true for a use that only opens the dice picker', () => {
		expect(spendsChargesWithDice(itemWith({ type: 'situationalRollMode' }))).toBe(true);
	});

	it.each([
		'actionDelta',
		'freeAssess',
		'freeMove',
		'grantActivation',
		'holdOnTarget',
		'markTarget',
		'optionWindow',
		'tableRoll',
	])('is false for a use that also has a %s rule, which acts on the use', (type) => {
		expect(spendsChargesWithDice(itemWith({ type }))).toBe(false);
		expect(spendsChargesWithDice(itemWith({ type, disabled: true }))).toBe(true);
	});
});
