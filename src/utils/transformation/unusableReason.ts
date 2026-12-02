import { UNARMED_STRIKE } from '../damage/unarmedStrikeId.js';
import { type CurrentForm, currentForm, type FormHolder, isWithoutItsForm } from './currentForm.js';
import { type FormPart, formIdOf } from './formPart.js';
import { type GroupedItem, keepGroupOf } from './keepGroupOf.js';

export const UNUSABLE_REASON = 'NIMBLE.transformation.unusable.reason';
export const FORM_ENDED_REASON = 'NIMBLE.transformation.unusable.formEnded';

/** The language key of why a thing is Unusable. */
export type UnusableReason = typeof UNUSABLE_REASON | typeof FORM_ENDED_REASON;

/** An item as Unusable reads it. */
export type UsableItem = GroupedItem & Pick<FormPart, 'flags'> & { id?: string | null };

export type ItemOrUnarmedStrike = UsableItem | typeof UNARMED_STRIKE;

const identifierOf = ({ system }: UsableItem) =>
	String((system as { identifier?: unknown } | null | undefined)?.identifier ?? '');

/**
 * Class and subclass items always stay, and so do the Form's own items. Then a single tick decides, then
 * Never keep and Always keep, and then the group.
 */
function keeps({ effectId, keep }: CurrentForm, item: UsableItem): boolean {
	const group = keepGroupOf(item);
	if (!group || formIdOf(item) === effectId) return true;
	const tick = item.id ? keep.items[item.id] : undefined;
	if (typeof tick === 'boolean') return tick;
	const identifier = identifierOf(item);
	if (identifier && keep.never.includes(identifier)) return false;
	if (identifier && keep.always.includes(identifier)) return true;
	return keep.groups[group];
}

/**
 * Null when the actor can use the item, or Unarmed Strike, now. Else the language key of the reason.
 * It reads the current Form; nothing is stored on the item. A part of a Form that is not on is never usable.
 */
export function unusableReason(
	actor: FormHolder,
	thing: ItemOrUnarmedStrike,
): UnusableReason | null {
	if (thing !== UNARMED_STRIKE && isWithoutItsForm(thing, actor)) return FORM_ENDED_REASON;
	const form = currentForm(actor);
	if (!form) return null;
	const kept = thing === UNARMED_STRIKE ? form.keep.groups.unarmedStrike : keeps(form, thing);
	return kept ? null : UNUSABLE_REASON;
}
