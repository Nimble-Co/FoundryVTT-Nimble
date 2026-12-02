import { type CurrentForm, currentForm, type FormHolder } from './currentForm.js';
import { type FormPart, formIdOf } from './formPart.js';
import { type GroupedItem, keepGroupOf } from './keepGroupOf.js';

/** Unarmed Strike is not an item, so it has its own value. */
export const UNARMED_STRIKE = 'unarmedStrike';

export const UNUSABLE_REASON = 'NIMBLE.transformation.unusable.reason';

export type UsableThing = (FormPart & GroupedItem) | typeof UNARMED_STRIKE;

/**
 * Class and subclass items always stay, and so do the Form's own items. Then a single tick decides, and
 * then the group.
 */
function keeps({ effectId, keep }: CurrentForm, item: FormPart & GroupedItem): boolean {
	const group = keepGroupOf(item);
	if (!group || formIdOf(item) === effectId) return true;
	const tick = item.id ? keep.items[item.id] : undefined;
	return typeof tick === 'boolean' ? tick : keep.groups[group];
}

/**
 * Null when the actor can use the item, or Unarmed Strike, now. Else the language key of the reason.
 * It reads the current Form; nothing is stored on the item.
 */
export function unusableReason(actor: FormHolder, thing: UsableThing): string | null {
	const form = currentForm(actor);
	if (!form) return null;
	const kept = thing === UNARMED_STRIKE ? form.keep.groups.unarmedStrike : keeps(form, thing);
	return kept ? null : UNUSABLE_REASON;
}
