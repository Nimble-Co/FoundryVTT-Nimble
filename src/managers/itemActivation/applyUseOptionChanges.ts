import type { ApplyEffectNode } from '#types/effectTree.js';
import type { UseOptionEffect } from '#types/useOption.d.ts';
import { childListsOf } from '#utils/treeManipulation/stepChildren.js';
import type { ChosenUseOptions } from '../../utils/spell/spellUseOptions.js';

interface OptionActivation {
	effects?: unknown[];
	targets?: { distance?: number } | null;
}

type NodeVisitor = (node: Record<string, unknown>) => void;

/** Visit each step of the tree, the steps in each child list too. */
function eachEffectNode(nodes: unknown, visit: NodeVisitor): void {
	if (!Array.isArray(nodes)) return;
	for (const node of nodes) {
		if (!node || typeof node !== 'object') continue;
		visit(node);
		for (const [, children] of childListsOf(node)) eachEffectNode(children, visit);
	}
}

/** Put the changes of the options the player turned on into the activation of the cast. */
export function applyUseOptionChanges(
	activation: OptionActivation | null | undefined,
	chosen: ChosenUseOptions,
): void {
	if (!activation) return;
	if (chosen.range > 0 && activation.targets) {
		activation.targets.distance = (activation.targets.distance || 0) + chosen.range;
	}
	if (chosen.damageType) {
		eachEffectNode(activation.effects, (node) => {
			if (node.type === 'damage') node.damageType = chosen.damageType;
		});
	}
	if (chosen.effects.length > 0) {
		activation.effects = [...(activation.effects ?? []), ...chosen.effects.map(selfStepOf)];
	}
}

/** A step of the card that gives the caster an effect of the option's item. */
function selfStepOf({ itemUuid, effectId }: UseOptionEffect, index: number): ApplyEffectNode {
	return {
		id: `useOption${index}${effectId}`,
		type: 'applyEffect',
		effectId,
		effectItemUuid: itemUuid,
		recipient: 'self',
		parentContext: null,
		parentNode: null,
	};
}
