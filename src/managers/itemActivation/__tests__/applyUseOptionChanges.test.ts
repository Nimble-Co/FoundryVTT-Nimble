import { noChosenUseOptions } from '../../../utils/spell/spellUseOptions.js';
import { applyUseOptionChanges } from '../applyUseOptionChanges.js';

describe('the effects of the chosen options', () => {
	it('gives each effect step its own id, also when two items share an effect id', () => {
		const activation: { effects?: unknown[] } = { effects: [] };
		applyUseOptionChanges(activation, {
			...noChosenUseOptions(),
			effects: [
				{ itemUuid: 'Item.first', effectId: 'aura' },
				{ itemUuid: 'Item.second', effectId: 'aura' },
			],
		});

		const steps = activation.effects as Array<{ id: string; effectItemUuid: string }>;
		expect(steps.map((step) => step.effectItemUuid)).toEqual(['Item.first', 'Item.second']);
		expect(new Set(steps.map((step) => step.id)).size).toBe(2);
	});
});

describe('the damage type of the chosen options', () => {
	it('changes every damage step, the nested ones under each child list too', () => {
		const damage = (id: string) => ({ id, type: 'damage', damageType: 'fire' });
		const activation = {
			effects: [
				{ ...damage('top'), on: { hit: [damage('onHit')] } },
				{
					id: 'save',
					type: 'savingThrow',
					on: { failedSave: [damage('failed')], failedSaveBy: { 5: [damage('byFive')] } },
					sharedRolls: [damage('shared')],
				},
			],
		};

		applyUseOptionChanges(activation, { ...noChosenUseOptions(), damageType: 'cold' });

		const types = JSON.stringify(activation).match(/"damageType":"\w+"/g);
		expect(types).toEqual(Array(5).fill('"damageType":"cold"'));
	});
});
