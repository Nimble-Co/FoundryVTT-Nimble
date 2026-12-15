import { describe, expect, it } from 'vitest';
import { actorWithMaxHpGain, averageHpGainOf } from '../levelUpHpGain.js';

describe('averageHpGainOf', () => {
	it('is the average of the hit die of the first class, rounded up', () => {
		expect(averageHpGainOf({ classes: { shadowmancer: { system: { hitDieSize: 8 } } } })).toBe(5);
	});

	it('reads the hit die after the size bonus', () => {
		expect(
			averageHpGainOf({
				classes: { shadowmancer: { system: { hitDieSize: 8 } } },
				system: { attributes: { hitDiceSizeBonus: 1 } },
			}),
		).toBe(6);
	});

	it('reads a d6 when the hero has no class', () => {
		expect(averageHpGainOf({})).toBe(4);
	});
});

describe('actorWithMaxHpGain', () => {
	const rollData = { attributes: { hp: { max: 12, value: 7 } }, level: 14 };
	const actor = { name: 'Hero', isOwner: true, getRollData: () => rollData };

	it('reads the max HP with the gain added, and keeps the other roll data', () => {
		const after = actorWithMaxHpGain(actor, 5);

		expect(after.getRollData?.()).toEqual({ attributes: { hp: { max: 17, value: 7 } }, level: 14 });
		expect(after.name).toBe('Hero');
		expect(after.isOwner).toBe(true);
	});

	it('does not change the roll data of the actor', () => {
		actorWithMaxHpGain(actor, 5).getRollData?.();

		expect(rollData.attributes.hp.max).toBe(12);
	});
});
