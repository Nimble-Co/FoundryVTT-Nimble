import { describe, expect, it } from 'vitest';
import type { EffectNode } from '#types/effectTree.js';
import { findNodeById } from '../findNodeById.js';
import { flattenEffectsTree } from '../flattenEffectsTree.js';
import { reconstructEffectsTree } from '../reconstructEffectsTree.js';

const note = (id: string): EffectNode => ({
	id,
	type: 'note',
	noteType: 'general',
	text: id,
	parentContext: null,
	parentNode: null,
});

function saveTree(): EffectNode[] {
	return [
		{
			id: 'save',
			type: 'savingThrow',
			savingThrowType: 'dexterity',
			sharedRolls: [
				{
					id: 'shared',
					type: 'damage',
					damageType: 'fire',
					formula: '1d6',
					on: { failedSave: [note('sharedFail')] },
					parentContext: null,
					parentNode: null,
				},
			],
			on: {
				failedSave: [note('fail')],
				passedSave: [note('pass')],
				failedSaveBy: { 2: [note('failByTwo')], 5: [note('failByFive')] },
			},
			parentContext: null,
			parentNode: null,
		},
	];
}

/** The tree with each node's parent fields, as a flatten and a rebuild write them. */
function idsByPlace(nodes: EffectNode[]): unknown {
	return nodes.map((node) => {
		const save = node as EffectNode & { on?: Record<string, unknown>; sharedRolls?: EffectNode[] };
		return {
			id: node.id,
			on: save.on
				? Object.fromEntries(
						Object.entries(save.on).map(([key, value]) => [
							key,
							Array.isArray(value)
								? idsByPlace(value)
								: Object.fromEntries(
										Object.entries(value as Record<string, EffectNode[]>).map(([degree, list]) => [
											degree,
											idsByPlace(list),
										]),
									),
						]),
					)
				: undefined,
			sharedRolls: save.sharedRolls ? idsByPlace(save.sharedRolls) : undefined,
		};
	});
}

describe('reconstructEffectsTree', () => {
	it('rebuilds every child list of a flattened tree, failedSaveBy by degree', () => {
		const rebuilt = reconstructEffectsTree(flattenEffectsTree(saveTree()));

		expect(idsByPlace(rebuilt)).toEqual(idsByPlace(saveTree()));
	});

	it('drops a child whose parent takes no children', () => {
		const flat = [note('parent'), { ...note('child'), parentNode: 'parent', parentContext: 'hit' }];

		expect(reconstructEffectsTree(flat).map((node) => node.id)).toEqual(['parent']);
	});

	it('drops a shared roll under a step that has no shared rolls', () => {
		const flat: EffectNode[] = [
			{
				id: 'dmg',
				type: 'damage',
				damageType: 'fire',
				formula: '1',
				parentContext: null,
				parentNode: null,
			},
			{ ...note('stray'), parentNode: 'dmg', parentContext: 'sharedRolls' },
		];

		const [damage] = reconstructEffectsTree(flat) as unknown as [{ on: Record<string, unknown> }];

		expect(damage.on).toEqual({});
	});

	it('drops a step that is not damage from the shared rolls of a save', () => {
		const flat = flattenEffectsTree(saveTree());
		flat.push({ ...note('notDamage'), parentNode: 'save', parentContext: 'sharedRolls' });

		const [save] = reconstructEffectsTree(flat) as unknown as [{ sharedRolls: EffectNode[] }];

		expect(save.sharedRolls.map((node) => node.id)).toEqual(['shared']);
	});
});

describe('findNodeById', () => {
	it('finds a step under failedSaveBy', () => {
		expect(findNodeById(saveTree(), 'failByFive')?.id).toBe('failByFive');
	});

	it('finds a step in the shared rolls of a save', () => {
		expect(findNodeById(saveTree(), 'sharedFail')?.id).toBe('sharedFail');
	});
});
