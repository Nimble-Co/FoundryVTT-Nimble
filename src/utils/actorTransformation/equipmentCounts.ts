import { type ActorTransformHolder, currentActorTransform } from './currentActorTransform.js';
import { keepGroupOf } from './keepGroupOf.js';
import type { UsableItem } from './unusableReason.js';

/**
 * Equipped armor, a shield or a weapon counts now. An Unusable one stays equipped but does not count,
 * except armor and shields while the Form keeps the actor's armor.
 */
export function equipmentCounts(
	actor: ActorTransformHolder | null | undefined,
	item: UsableItem,
): boolean {
	if (!actor || !item.unusable) return true;
	return keepGroupOf(item) === 'armor' && currentActorTransform(actor)?.numbers.armor === 'keep';
}
