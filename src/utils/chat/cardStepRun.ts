import { stepActionsOf } from '#stepKinds/stepActions.js';
import type { EffectNode } from '#types/effectTree.js';
import type { StepCard } from '#types/stepKind.d.ts';
import { flattenEffectsTree } from '#utils/treeManipulation/flattenEffectsTree.js';
import { cardTargets } from './applyEffectFromCard.js';

/** The GM and the author of the card can change it. */
export function changesCard(card: StepCard): boolean {
	return game.user?.isGM === true || (!!card.author?.id && card.author.id === game.user?.id);
}

/** The GM, the author of the card, and for a step on the targets a player who owns one of them. */
export function mayClickStep(card: StepCard, recipient: string): boolean {
	if (changesCard(card)) return true;
	if (recipient === 'self' || recipient === 'heroes') return false;
	return cardTargets(card).some((actor) => actor.isOwner === true);
}

function stepOf(card: StepCard, nodeId: string): EffectNode | undefined {
	const tree = (card.system as { activation?: { effects?: EffectNode[] } } | undefined)?.activation
		?.effects;
	return flattenEffectsTree(tree ?? []).find((node) => node.id === nodeId);
}

/** Runs a step of the card here. The GM runs it for a player who may click it but not change the card. */
export async function runCardStep(card: StepCard, nodeId: string, undo = false): Promise<void> {
	const node = stepOf(card, nodeId);
	if (node) await stepActionsOf(node)?.run?.(card, node, undo);
}
