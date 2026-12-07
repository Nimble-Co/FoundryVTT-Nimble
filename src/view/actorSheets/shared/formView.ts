import { END_TRANSFORMATION } from '#utils/transformation/transformControls.js';
import type { Format, Localize } from './sheetSource.ts';

/** The Form that the actor is in, as a sheet reads it. */
export interface FormLike {
	/** the id of the Form's effect: each Form has its own */
	id: string;
	/** the creature that the actor turned into */
	name: string;
	/** this user can end it */
	canEnd: boolean;
	/** false when the Form has no End transformation, so it ends only with its effect */
	endable?: boolean;
	/** The Speeds that are the creature's number, so the actor's own bonuses to them do not count. */
	givenSpeeds?: readonly string[];
	/** the Form keeps no Unarmed Strike; absent = usable */
	unarmedStrikeUnusable?: boolean;
}

export interface EndFormView {
	/** of its row on the character sheet, and of its card on the NPC sheet */
	id: string;
	label: string;
	hint: string;
	icon: string;
	intent: { kind: 'endTransformation' };
}

/** End transformation, only while the actor is transformed and for a user who can end it. */
export function endFormView(form: FormLike | null, localize: Localize): EndFormView | null {
	if (!form?.canEnd) return null;
	return {
		id: 'end-transformation',
		label: localize(END_TRANSFORMATION.label),
		hint: localize(END_TRANSFORMATION.hint),
		icon: END_TRANSFORMATION.icon,
		intent: { kind: 'endTransformation' },
	};
}

/** The line under the name of the actor, which starts with its Form: "Owl form, Level 1 Tiny Beast". */
export function lineWithForm(form: FormLike | null, line: string, format: Format): string {
	if (!form) return line;
	if (!line) return format('NIMBLE.transformation.form', { form: form.name });
	return format('NIMBLE.actorSheet.shared.formLine', { form: form.name, line });
}
