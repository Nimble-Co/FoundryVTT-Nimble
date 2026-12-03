import type { EffectNode } from '#types/effectTree.js';
import { flattenEffectsTree } from '#utils/treeManipulation/flattenEffectsTree.js';

/** The steps of an activation roll dice: a damage or healing step anywhere in them. */
export function activationRollsDice(effects: readonly unknown[] | undefined): boolean {
	return flattenEffectsTree([...(effects ?? [])] as EffectNode[]).some(
		(node) => node.type === 'damage' || node.type === 'healing',
	);
}
