import { canTransformByHand } from '#utils/transformation/canTransformByHand.js';
import { currentForm } from '#utils/transformation/currentForm.js';
import type { FormLike } from './formView.ts';

type SheetActor = Parameters<typeof currentForm>[0] & Parameters<typeof canTransformByHand>[0];

/** The Form that the actor of a sheet is in now. */
export function sheetForm(actor: SheetActor): FormLike | null {
	const form = currentForm(actor);
	return form && { name: form.name, canEnd: canTransformByHand(actor) };
}
