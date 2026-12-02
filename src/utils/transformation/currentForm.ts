import type { FormLook } from '../../models/activeEffect/nimbleEffectChoices.js';
import { type FormPart, formIdOf } from './formPart.js';
import type { TokenSize } from './tokenSize.js';

/** The settings of a Form, as its effect stores them. */
export interface FormData {
	creature: { uuid: string; name: string };
	look: FormLook;
	/** The size of the creature's token. */
	tokenSize: TokenSize;
}

export interface FormEffect extends FormPart {
	active: boolean;
	disabled?: boolean;
	duration?: { expired?: boolean } | null;
	system: object;
}

export interface FormHolder {
	effects: Iterable<FormEffect>;
}

export interface CurrentForm {
	effectId: string;
	/** The name of the creature that the actor turned into. */
	name: string;
	tokenSize: TokenSize;
}

const formOf = ({ system }: FormEffect) => (system as { form?: FormData | null }).form ?? null;

/** The effect of a Form that is off or that has expired. Core does not apply it, so the Form must end. */
export function isOffForm(effect: FormEffect): boolean {
	return !!formOf(effect) && (!!effect.disabled || !!effect.duration?.expired);
}

/**
 * A part of a Form whose Form is not on, so it does nothing. It reads only the effect of its own Form,
 * so the effect of a part never asks about itself.
 */
export function isWithoutItsForm(part: FormPart, actor: FormHolder | null | undefined): boolean {
	const id = formIdOf(part);
	if (!id) return false;
	for (const effect of actor?.effects ?? []) {
		if (effect.id === id) return !formOf(effect) || !effect.active;
	}
	return true;
}

/** The Form an actor is in now, or null in its normal form. */
export function currentForm(actor: FormHolder): CurrentForm | null {
	for (const effect of actor.effects) {
		const { id, active } = effect;
		const form = formOf(effect);
		if (id && active && form) {
			return { effectId: id, name: form.creature.name, tokenSize: form.tokenSize };
		}
	}
	return null;
}
