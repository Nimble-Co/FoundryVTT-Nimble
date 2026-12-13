import { describe, expect, it } from 'vitest';
import { hitDiceBySize } from '../hitDiceBySize.js';

const noBonus = { bonusHitDice: [], hitDiceSizeBonus: 0 };

describe('hitDiceBySize', () => {
	it('gives each class die size its level as the total and the stored current', () => {
		expect(
			hitDiceBySize({
				...noBonus,
				classes: [{ hitDieSize: 8, classLevel: 5 }],
				hitDice: { 8: { current: 3 } },
			}),
		).toEqual({ 8: { current: 3, total: 5, temporary: 0 } });
	});

	it('counts the stored current once when two classes share a die size', () => {
		expect(
			hitDiceBySize({
				...noBonus,
				classes: [
					{ hitDieSize: 10, classLevel: 3 },
					{ hitDieSize: 10, classLevel: 2 },
				],
				hitDice: { 10: { current: 4 } },
			}),
		).toEqual({ 10: { current: 4, total: 5, temporary: 0 } });
	});

	it('adds bonus dice and rule bonuses to the total, with the size bonus', () => {
		expect(
			hitDiceBySize({
				classes: [{ hitDieSize: 6, classLevel: 2 }],
				bonusHitDice: [{ size: 4, value: 1 }],
				hitDiceSizeBonus: 1,
				hitDice: { 8: { current: 2 }, 6: { current: 1, bonus: 1 } },
			}),
		).toEqual({
			8: { current: 2, total: 3, temporary: 0 },
			6: { current: 1, total: 1, temporary: 0 },
		});
	});

	it('keeps current between 0 and the total', () => {
		expect(
			hitDiceBySize({
				...noBonus,
				classes: [{ hitDieSize: 8, classLevel: 2 }],
				hitDice: { 8: { current: 9 } },
			}),
		).toEqual({ 8: { current: 2, total: 2, temporary: 0 } });
	});

	it('lets temporary dice take current above the total', () => {
		expect(
			hitDiceBySize({
				...noBonus,
				classes: [{ hitDieSize: 8, classLevel: 5 }],
				hitDice: { 8: { current: 7, temporary: 2 } },
			}),
		).toEqual({ 8: { current: 7, total: 5, temporary: 2 } });
	});

	it('never counts more temporary dice than the current', () => {
		expect(
			hitDiceBySize({
				...noBonus,
				classes: [{ hitDieSize: 8, classLevel: 5 }],
				hitDice: { 8: { current: 1, temporary: 3 } },
			}),
		).toEqual({ 8: { current: 1, total: 5, temporary: 1 } });
	});

	it('does not let a negative rule bonus make a negative total', () => {
		expect(
			hitDiceBySize({
				...noBonus,
				classes: [{ hitDieSize: 8, classLevel: 3 }],
				hitDice: { 8: { current: 3, bonus: -5 } },
			}),
		).toEqual({ 8: { current: 0, total: 0, temporary: 0 } });
	});
});
