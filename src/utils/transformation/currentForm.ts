import type { FormLook } from '../../models/activeEffect/nimbleEffectChoices.js';

/** The settings of a Form, as its effect stores them. */
export interface FormData {
	creature: { uuid: string; name: string };
	look: FormLook;
}

interface FormEffect {
	id: string | null;
	active: boolean;
	system: object;
}

export interface FormHolder {
	effects: Iterable<FormEffect>;
}

export interface CurrentForm {
	effectId: string;
	/** The name of the creature that the actor turned into. */
	name: string;
}

/** The Form an actor is in now, or null in its normal form. */
export function currentForm(actor: FormHolder): CurrentForm | null {
	for (const { id, active, system } of actor.effects) {
		const { form } = system as { form?: FormData | null };
		if (id && active && form) return { effectId: id, name: form.creature.name };
	}
	return null;
}
