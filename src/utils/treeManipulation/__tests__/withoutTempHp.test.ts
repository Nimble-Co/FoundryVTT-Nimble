import { describe, expect, it } from 'vitest';
import type { EffectNode } from '#types/effectTree.js';
import { withoutTempHp } from '../withoutTempHp.js';

const temp = { id: 'temp', type: 'healing', healingType: 'tempHealing', formula: '5' };
const heal = { id: 'heal', type: 'healing', healingType: 'healing', formula: '5' };

describe('withoutTempHp', () => {
	it('takes out temp healing in each branch, and keeps the other steps', () => {
		const effects = [
			{
				id: 'save',
				type: 'savingThrow',
				on: { failedSave: [temp, heal], failedSaveBy: { 5: [temp] } },
				sharedRolls: [{ id: 'roll', type: 'damage', on: { hit: [temp] } }],
			},
			temp,
		] as unknown as EffectNode[];

		expect(withoutTempHp(effects)).toEqual([
			{
				id: 'save',
				type: 'savingThrow',
				on: { failedSave: [heal], failedSaveBy: { 5: [] } },
				sharedRolls: [{ id: 'roll', type: 'damage', on: { hit: [] } }],
			},
		]);
	});

	it('unlinks an effect from the temp HP it gave', () => {
		const shift = { id: 'shift', type: 'applyEffect', tempHealingNodeId: 'temp' };

		expect(withoutTempHp([shift] as unknown as EffectNode[])).toEqual([
			{ ...shift, tempHealingNodeId: null },
		]);
	});
});
