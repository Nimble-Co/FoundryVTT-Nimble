import type { DefendOptionRule } from '../../models/rules/defendOption.js';
import { actorRules } from '../actor/actorRules.js';
import { currentActorTransform } from '../actorTransformation/currentActorTransform.js';
import { cannotUseReason } from '../heroicActions/cannotUse.js';
import type { IncomingReactionEntry } from '../incomingReactions/incomingReactionEntry.js';
import { firstItemsOf, givesActorTransform } from './firstItem.js';

type Hero = Actor.Implementation;

/** The Defend Option row that an Interpose entry of the card belongs to: a row with its own range. */
export function ownInterposeRule(
	actor: Hero,
	entry: Pick<IncomingReactionEntry, 'source' | 'ruleId' | 'itemUuid'>,
): DefendOptionRule | null {
	if (entry.source !== 'rule' || !entry.ruleId) return null;
	return (
		actorRules<DefendOptionRule>(actor as { rules?: unknown }).find(
			(rule) =>
				rule.type === 'defendOption' &&
				rule.id === entry.ruleId &&
				rule.parentDocument?.uuid === entry.itemUuid,
		) ?? null
	);
}

/** The effect id of the hero's Form, when the row's item starts a Form and so ends that one first. */
export function actorTransformEndedBy(
	actor: Hero,
	rule: Pick<DefendOptionRule, 'items'>,
): string | null {
	if (!firstItemsOf(actor as never, rule).some(givesActorTransform)) return null;
	return currentActorTransform(actor as never)?.effectId ?? null;
}

/** Why the row with its own Interpose cannot be used: a Cannot use rule that its item does not end. */
export function ownInterposeStopped(
	actor: Hero,
	rule: Pick<DefendOptionRule, 'items'>,
): string | null {
	return cannotUseReason(actor, ['interpose', 'defend'], {
		exceptActorTransform: actorTransformEndedBy(actor, rule),
	});
}
