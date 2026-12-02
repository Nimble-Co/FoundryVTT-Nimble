import { currentForm, type FormHolder } from './currentForm.js';
import { keepGroupOf } from './keepGroupOf.js';
import { type UsableItem, unusableReason } from './unusableReason.js';

/**
 * Equipped armor, a shield or a weapon counts now. An Unusable one stays equipped but does not count,
 * except armor and shields while the Form keeps the actor's armor.
 */
export function equipmentCounts(actor: FormHolder | null | undefined, item: UsableItem): boolean {
	if (!actor || !unusableReason(actor, item)) return true;
	return keepGroupOf(item) === 'armor' && currentForm(actor)?.numbers.armor === 'keep';
}
