import { END_TRANSFORMATION } from '#utils/transformation/transformControls.js';
import type { Format, Localize } from './sheetSource.ts';

/** The Form that the actor is in, as a sheet reads it. */
export interface FormLike {
	/** the creature that the actor turned into */
	name: string;
	/** this user can end it */
	canEnd: boolean;
}

export interface EndFormView {
	label: string;
	hint: string;
	icon: string;
	intent: { kind: 'endTransformation' };
}

/** End transformation, only while the actor is transformed and for a user who can end it. */
export function endFormView(form: FormLike | null, localize: Localize): EndFormView | null {
	if (!form?.canEnd) return null;
	return {
		label: localize(END_TRANSFORMATION.label),
		hint: localize(END_TRANSFORMATION.hint),
		icon: END_TRANSFORMATION.icon,
		intent: { kind: 'endTransformation' },
	};
}

/** The line under the name of the actor, which starts with its Form: "Owl form, Level 1 Tiny Beast". */
export function lineWithForm(form: FormLike | null, line: string, format: Format): string {
	return form ? format('NIMBLE.transformation.formLine', { form: form.name, line }) : line;
}
