import { UNARMED_STRIKE } from '../damage/unarmedStrikeId.js';
import { type CurrentForm, currentForm, type FormHolder, isWithoutItsForm } from './currentForm.js';
import { type FormPart, formIdOf } from './formPart.js';
import { type GroupedItem, keepGroupOf } from './keepGroupOf.js';

export const UNUSABLE_REASON = 'NIMBLE.transformation.unusable.reason';
export const FORM_ENDED_REASON = 'NIMBLE.transformation.unusable.formEnded';

/** The language key of why a thing is Unusable. */
export type UnusableReason = typeof UNUSABLE_REASON | typeof FORM_ENDED_REASON;

/**
 * An item as Unusable reads it. Data preparation of its actor sets `unusable`: null when the actor can
 * use the item now, else the reason. An item that no actor prepared has none, and is usable.
 */
export type UsableItem = GroupedItem &
	Pick<FormPart, 'flags'> & { id?: string | null; unusable?: UnusableReason | null };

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

/** A part of a Form that is not on is never usable. */
function reasonOf(actor: FormHolder, form: CurrentForm | null, item: UsableItem) {
	if (isWithoutItsForm(item, actor)) return FORM_ENDED_REASON;
	if (!form) return null;
	return keeps(form, item) ? null : UNUSABLE_REASON;
}

/**
 * The data preparation step: finds the actor's Form once, and sets on each item whether it is Unusable
 * and why. Gives the Form, or null.
 */
export function prepareUnusable(
	actor: FormHolder & { items: Iterable<UsableItem> },
): CurrentForm | null {
	const form = currentForm(actor);
	for (const item of actor.items) item.unusable = reasonOf(actor, form, item);
	return form;
}

/** Null when the actor can use the item, or Unarmed Strike, now. Else the language key of the reason. */
export function unusableReason(
	actor: FormHolder,
	thing: ItemOrUnarmedStrike,
): UnusableReason | null {
	if (thing !== UNARMED_STRIKE) return thing.unusable ?? null;
	const form = currentForm(actor);
	return form && !form.keep.groups.unarmedStrike ? UNUSABLE_REASON : null;
}
