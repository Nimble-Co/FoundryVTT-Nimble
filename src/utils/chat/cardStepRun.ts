import type {
	ApplyEffectNode,
	EffectNode,
	EndConditionsNode,
	HealingNode,
	WoundNode,
} from '#types/effectTree.js';
import { flattenEffectsTree } from '#utils/treeManipulation/flattenEffectsTree.js';
import { applyEffectFromCard, cardTargets, type EffectCard } from './applyEffectFromCard.js';
import { endConditionsFromCard } from './endConditionsFromCard.js';
import { giveWoundsFromCard } from './woundFromCard.js';

interface StepCard extends EffectCard {
	author?: { id?: string | null } | null;
	applyHealing?(value: number, type?: string, effectId?: string, recipient?: 'self'): Promise<void>;
	undoHealing?(effectId: string): Promise<void>;
}

/** The GM and the author of the card can change it. */
export function changesCard(card: StepCard): boolean {
	return game.user?.isGM === true || (!!card.author?.id && card.author.id === game.user?.id);
}

/** The GM, the author of the card, and for a step on the targets a player who owns one of them. */
export function mayClickStep(card: StepCard, recipient: string): boolean {
	if (changesCard(card)) return true;
	return recipient !== 'self' && cardTargets(card).some((actor) => actor.isOwner === true);
}

function stepOf(card: StepCard, nodeId: string): EffectNode | undefined {
	const tree = (card.system as { activation?: { effects?: EffectNode[] } } | undefined)?.activation
		?.effects;
	return flattenEffectsTree(tree ?? []).find((node) => node.id === nodeId);
}

/** Runs a step of the card here. The GM runs it for a player who may click it but not change the card. */
export async function runCardStep(card: StepCard, nodeId: string, undo = false): Promise<void> {
	const node = stepOf(card, nodeId);
	switch (node?.type) {
		case 'applyEffect':
			await applyEffectFromCard(card, node as ApplyEffectNode);
			return;
		case 'wound':
			return giveWoundsFromCard(card, node as WoundNode);
		case 'endConditions':
			return endConditionsFromCard(card, node as EndConditionsNode);
		case 'healing': {
			const healing = node as HealingNode;
			if (undo) return card.undoHealing?.(healing.id);
			const total = Number(healing.roll?.total ?? 0);
			return card.applyHealing?.(total, healing.healingType, healing.id, healing.recipient);
		}
	}
}
