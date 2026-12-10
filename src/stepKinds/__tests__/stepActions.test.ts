import { describe, expect, it } from 'vitest';
import type { EffectNode } from '#types/effectTree.js';
import type { UseChip } from '#types/stepKind.d.ts';
import { chipName } from '#view/chat/components/chipName.js';
import { STEP_ACTIONS, stepActionsOf } from '../stepActions.js';
import { STEP_SHAPES } from '../stepShapes.js';

const step = (node: Partial<EffectNode> & { type: EffectNode['type'] }): UseChip => ({
	kind: 'step',
	node: { id: 'n', parentContext: null, parentNode: null, ...node } as EffectNode,
});

describe('STEP_ACTIONS', () => {
	it('has the same kinds as STEP_SHAPES', () => {
		expect(Object.keys(STEP_ACTIONS).sort()).toEqual(Object.keys(STEP_SHAPES).sort());
	});

	it('has no actions for a type that no kind has', () => {
		expect(stepActionsOf({ type: 'condition' } as unknown as EffectNode)).toBeNull();
	});

	it('applies on use only the Apply Effect, End Conditions and Wound steps for the user', () => {
		const onUse = Object.entries(STEP_ACTIONS)
			.filter(([, actions]) => 'onUse' in actions)
			.map(([type]) => type);

		expect(onUse.sort()).toEqual(['applyEffect', 'endConditions', 'wound']);
	});
});

describe('chipName', () => {
	it('names a chip by its kind', () => {
		expect(chipName(step({ type: 'pool', poolIdentifier: 'fury' } as never), {})).toBe('fury');
		expect(
			chipName(step({ type: 'useItem', items: [{ name: 'A' }, { name: 'B' }] } as never), {}),
		).toBe('A, B');
		expect(chipName(step({ type: 'note', text: 'x' } as never), {})).toBe('');
	});

	it('names the damage chip by its damage types, or Apply Damage', () => {
		const damage = (types: string[]): UseChip => ({
			kind: 'damage',
			nodes: types.map((damageType, index) => ({
				id: `d${index}`,
				type: 'damage',
				damageType,
				formula: '1',
				parentContext: null,
				parentNode: null,
			})),
		});
		const config = CONFIG.NIMBLE.damageTypes as Record<string, string>;

		expect(chipName(damage(['fire', 'fire']), {})).toBe(config.fire);
		expect(chipName(damage(['']), {})).toBe('Apply Damage');
	});
});
