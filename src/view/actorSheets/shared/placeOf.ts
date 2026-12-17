import type { EffectNode } from '#types/effectTree.js';
import { flattenEffectsTree } from '#utils/treeManipulation/flattenEffectsTree.js';
import { activationCost, activationOf, enabledRules } from './itemFields.ts';
import type { ItemLike } from './sheetSource.ts';

/** Where a feature shows: on Actions, in Reactions, or only on Features (passive). */
export type ItemPlace = 'action' | 'reaction' | 'passive';

const ACT_RULES = new Set(['chargeConsumer', 'markTarget', 'resourceCost']);

/** A step of the item's activation gives the user an effect. */
function givesSelfEffect(item: ItemLike): boolean {
	const steps = activationOf(item).effects;
	if (!Array.isArray(steps)) return false;
	return flattenEffectsTree(steps as (EffectNode | string)[]).some(
		(step) => step?.type === 'applyEffect' && step.recipient === 'self',
	);
}

/**
 * A reaction cost puts the item in Reactions. An action cost, a consumer that you spend
 * by hand, a rule that you aim, or a step that gives you an effect puts it on Actions.
 * A consumer spent from a chat card button is not spent by hand. A summon whose activation
 * is not an action is started from Companions, so its use limit does not put it on Actions.
 * All else is passive.
 */
export function placeOf(item: ItemLike): ItemPlace {
	const cost = activationCost(item);
	if (cost.isReaction || cost.type === 'reaction') return 'reaction';
	if (cost.type === 'action') return 'action';
	const rules = enabledRules(item);
	if (rules.some((rule) => rule.type === 'summon')) return 'passive';
	const acts = rules.some(
		(rule) =>
			(ACT_RULES.has(rule.type) && !(rule.type === 'chargeConsumer' && rule.fields.cardOffer)) ||
			(rule.type === 'diceConsumer' && (rule.fields.mode ?? 'manual') === 'manual'),
	);
	return acts || givesSelfEffect(item) ? 'action' : 'passive';
}
