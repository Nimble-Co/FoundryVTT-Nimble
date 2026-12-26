import { UNARMED_STRIKE } from '../damage/unarmedStrikeId.js';
import { type ActorTransformPart, actorTransformIdOf } from './actorTransformPart.js';
import {
	type ActorTransformHolder,
	type CurrentActorTransform,
	currentActorTransform,
	isWithoutItsActorTransform,
} from './currentActorTransform.js';
import { type GroupedItem, keepGroupOf } from './keepGroupOf.js';

export const UNUSABLE_REASON = 'NIMBLE.transformation.unusable.reason';
export const ACTOR_TRANSFORM_ENDED_REASON = 'NIMBLE.transformation.unusable.formEnded';

/** The language key of why a thing is Unusable. */
export type UnusableReason = typeof UNUSABLE_REASON | typeof ACTOR_TRANSFORM_ENDED_REASON;

/**
 * An item as Unusable reads it. Data preparation of its actor sets `unusable`: null when the actor can
 * use the item now, else the reason. An item that no actor prepared has none, and is usable.
 */
export type UsableItem = GroupedItem &
	Pick<ActorTransformPart, 'flags'> & {
		id?: string | null;
		unusable?: UnusableReason | null;
		/** the name of the feature that replaces this one now; see `prepareReplaced` */
		replacedBy?: string | null;
	};

export type ItemOrUnarmedStrike = UsableItem | typeof UNARMED_STRIKE;

const identifierOf = ({ system }: UsableItem) =>
	String((system as { identifier?: unknown } | null | undefined)?.identifier ?? '');

/**
 * Class and subclass items always stay, and so do the Form's own items. Then a single tick decides, then
 * Never keep and Always keep, and then the group.
 */
function keeps({ effectId, keep }: CurrentActorTransform, item: UsableItem): boolean {
	const group = keepGroupOf(item);
	if (!group || actorTransformIdOf(item) === effectId) return true;
	const tick = item.id ? keep.items[item.id] : undefined;
	if (typeof tick === 'boolean') return tick;
	const identifier = identifierOf(item);
	if (identifier && keep.never.includes(identifier)) return false;
	if (identifier && keep.always.includes(identifier)) return true;
	return keep.groups[group];
}

/** A part of a Form that is not on is never usable. */
function reasonOf(
	actor: ActorTransformHolder,
	form: CurrentActorTransform | null,
	item: UsableItem,
) {
	if (isWithoutItsActorTransform(item, actor)) return ACTOR_TRANSFORM_ENDED_REASON;
	if (!form) return null;
	return keeps(form, item) ? null : UNUSABLE_REASON;
}

/**
 * The data preparation step: finds the actor's Form once, and sets on each item whether it is Unusable
 * and why. Gives the Form, or null.
 */
export function prepareUnusable(
	actor: ActorTransformHolder & { items: Iterable<UsableItem> },
): CurrentActorTransform | null {
	const form = currentActorTransform(actor);
	for (const item of actor.items) item.unusable = reasonOf(actor, form, item);
	return form;
}

/** Null when the actor can use the item, or Unarmed Strike, now. Else the language key of the reason. */
export function unusableReason(
	actor: ActorTransformHolder,
	thing: ItemOrUnarmedStrike,
): UnusableReason | null {
	if (thing !== UNARMED_STRIKE) return thing.unusable ?? null;
	const form = currentActorTransform(actor);
	return form && !form.keep.groups.unarmedStrike ? UNUSABLE_REASON : null;
}
