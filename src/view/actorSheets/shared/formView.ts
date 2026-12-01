import type { Format, Localize } from './sheetSource.ts';

/** The Form that the actor is in, as a sheet reads it. */
export interface FormLike {
	/** the creature that the actor turned into */
	name: string;
}

export interface EndFormView {
	label: string;
	hint: string;
	icon: string;
	intent: { kind: 'endTransformation' };
}

/** End transformation, only while the actor is transformed. */
export function endFormView(form: FormLike | null, localize: Localize): EndFormView | null {
	if (!form) return null;
	return {
		label: localize('NIMBLE.transformation.end'),
		hint: localize('NIMBLE.transformation.endHint'),
		icon: 'fa-solid fa-arrow-rotate-left',
		intent: { kind: 'endTransformation' },
	};
}

/** The line under the name of the actor, which starts with its Form: "Owl form, Level 1 Tiny Beast". */
export function lineWithForm(form: FormLike | null, line: string, format: Format): string {
	return form ? format('NIMBLE.transformation.formLine', { form: form.name, line }) : line;
}
