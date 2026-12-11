import { describe, expect, it } from 'vitest';
import type { EffectNode } from '#types/effectTree.js';
import type { StepType } from '#types/stepKind.d.ts';
import { getNodeOptions } from '#view/sheets/pages/itemActivationEffectsConfigTabHelpers.js';
import { isStepType, STEP_SHAPES, stepKindLookup, stepShapeOf } from '../stepShapes.js';

const TYPES = Object.keys(STEP_SHAPES) as StepType[];

describe('STEP_SHAPES', () => {
	it('has a kind for each stored step type', () => {
		expect(TYPES.sort()).toEqual([
			'applyEffect',
			'damage',
			'damageOutcome',
			'endConditions',
			'healing',
			'move',
			'note',
			'pool',
			'savingThrow',
			'summonCreature',
			'useItem',
			'wound',
		]);
	});

	it.each(TYPES)('%s: a new step has its kind and its place', (type) => {
		const node = STEP_SHAPES[type].create('parent', 'hit');

		expect(node).toMatchObject({ type, parentNode: 'parent', parentContext: 'hit' });
		expect(node.id).toBeTruthy();
		expect(STEP_SHAPES[type].type).toBe(type);
	});

	it('gives a new damage step at the root a hit outcome, and crits and misses', () => {
		const node = STEP_SHAPES.damage.create(null, null);

		expect(node).toMatchObject({ canCrit: true, canMiss: true });
		expect(node.on?.hit?.map((child) => child.type)).toEqual(['damageOutcome']);
	});

	it('gives a shared roll of a save both save outcomes, half damage on a pass', () => {
		const node = STEP_SHAPES.damage.create('save', 'sharedRolls');

		expect(node.on?.failedSave).toMatchObject([{ outcome: 'fullDamage' }]);
		expect(node.on?.passedSave).toMatchObject([{ outcome: 'halfDamage' }]);
		expect(node.canCrit).toBeUndefined();
	});

	it('has no shape for a type that no kind has', () => {
		expect(isStepType('condition')).toBe(false);
		expect(stepShapeOf({ type: 'condition' } as unknown as EffectNode)).toBeNull();
	});

	it('looks up a kind in a table of every kind, and gives null for any other type', () => {
		const lookup = stepKindLookup(
			Object.fromEntries(TYPES.map((type) => [type, `${type} part`])) as Record<StepType, string>,
		);

		expect(lookup('damage')).toBe('damage part');
		for (const type of ['condition', 'toString', '__proto__', undefined, null, 3]) {
			expect(lookup(type)).toBeNull();
		}
	});
});

describe('the add menu', () => {
	const values = (node: { type?: string } | null) => getNodeOptions(node).map(({ value }) => value);

	it('offers each kind where it goes, in name order', () => {
		expect(values(null)).toEqual([
			'applyEffect',
			'damage',
			'endConditions',
			'healing',
			'move',
			'pool',
			'savingThrow',
			'summonCreature',
			'useItem',
			'wound',
		]);
		expect(values({ type: 'damage' })).toEqual([
			'applyEffect',
			'damage',
			'damageOutcome',
			'endConditions',
			'healing',
			'move',
			'note',
			'savingThrow',
			'wound',
		]);
		expect(values({ type: 'savingThrow' })).toEqual([
			'applyEffect',
			'damage',
			'endConditions',
			'healing',
			'move',
			'note',
			'wound',
		]);
		expect(values({ type: 'healing' })).toEqual([]);
	});
});
