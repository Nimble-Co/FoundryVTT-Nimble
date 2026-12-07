import {
	DEFAULT_FORM_HP,
	type FormAbilities,
	type FormHpChoices,
	type FormKeep,
	type FormKeepAtEnd,
	type FormLook,
	type FormNumberChoices,
	KEEP_ALL,
	LOOK_ONLY_NUMBERS,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import type { CreatureStats } from './creatureStats.js';
import { type FormPart, formIdOf } from './formPart.js';
import type { TokenSize } from './tokenSize.js';

/** The settings of a Form, as its effect stores them. */
export interface FormData {
	creature: { uuid: string; name: string };
	look: FormLook;
	/** The size of the creature's token. */
	tokenSize: TokenSize;
	/** A Form from before there were numbers has neither, and keeps the numbers of Look only. */
	numbers?: FormNumberChoices;
	stats?: CreatureStats | null;
	hp?: FormHpChoices;
	maxHp?: number | null;
	keepAtEnd?: FormKeepAtEnd;
	/** A Form from before the groups keeps all. */
	keep?: FormKeep;
	/** The creature's abilities that the Form gave. A Form from before them gave none. */
	abilities?: FormAbilities;
	/** False when the author of a Form from an item left out End transformation. */
	endable?: boolean;
	keepTempHpOnChange?: boolean;
	/** The identifier of the item that gave the Form. A manual Form has none. */
	identifier?: string;
}

export interface FormEffect extends FormPart {
	active: boolean;
	disabled?: boolean;
	duration?: { expired?: boolean } | null;
	system: object;
}

/** An actor, or a stand-in for one. A stand-in with no effects is in no Form. */
export interface FormHolder {
	effects?: Iterable<FormEffect>;
}

export interface CurrentForm {
	effectId: string;
	/** The name of the creature that the actor turned into. */
	name: string;
	/** Null when the Form keeps the size of the actor. */
	tokenSize: TokenSize | null;
	numbers: FormNumberChoices;
	stats: CreatureStats | null;
	/** Null when the actor keeps its HP. */
	maxHp: number | null;
	/** The Form ends when its own HP would fall to 0, before the actor can start Dying. */
	endsAtZero: boolean;
	/** The damage above the Form's HP goes on to the actor when the Form ends at 0 HP. */
	extraDamage: boolean;
	keep: Required<FormKeep>;
	/** The Form has End transformation. */
	endable: boolean;
	/** Its linked temp HP stay, linked to the next Form, on a change of form. */
	keepTempHpOnChange: boolean;
	/** The identifier of the item that gave the Form, or empty. */
	identifier: string;
}

const formOf = ({ system }: { system?: object | null }) =>
	(system as { form?: FormData | null } | null | undefined)?.form ?? null;

/** The effect, or its stored data, holds a Form. */
export function holdsForm(effect: { system?: object | null }): boolean {
	return !!formOf(effect);
}

/** The effect of a Form that is off or that has expired. Core does not apply it, so the Form must end. */
export function isOffForm(effect: FormEffect): boolean {
	return holdsForm(effect) && (!!effect.disabled || !!effect.duration?.expired);
}

/**
 * A part of a Form whose Form is not on, so it does nothing. It reads only the effect of its own Form,
 * so the effect of a part never asks about itself.
 */
export function isWithoutItsForm(
	part: Pick<FormPart, 'flags'>,
	actor: FormHolder | null | undefined,
): boolean {
	const id = formIdOf(part);
	if (!id) return false;
	for (const effect of actor?.effects ?? []) {
		if (effect.id === id) return !holdsForm(effect) || !effect.active;
	}
	return true;
}

interface EffectHolder extends FormPart {
	documentName?: string;
	actor?: FormHolder | null;
}

/** The effect, or the item that has it, is a part of a Form that is not on. */
export function isEffectWithoutItsForm(
	effect: FormPart & { parent: EffectHolder | null },
): boolean {
	const holder = effect.parent;
	if (holder?.documentName !== 'Item') return isWithoutItsForm(effect, holder as FormHolder | null);
	return isWithoutItsForm(effect, holder.actor) || isWithoutItsForm(holder, holder.actor);
}

/** The Form an actor is in now, or null in its normal form. */
export function currentForm(actor: FormHolder): CurrentForm | null {
	for (const effect of actor.effects ?? []) {
		const { id, active } = effect;
		const form = formOf(effect);
		if (id && active && form) {
			const numbers = { ...LOOK_ONLY_NUMBERS, ...form.numbers };
			const maxHp = numbers.hp === 'keep' ? null : (form.maxHp ?? null);
			const hp = { ...DEFAULT_FORM_HP, ...form.hp };
			return {
				effectId: id,
				name: form.creature.name,
				tokenSize: numbers.size === 'keep' ? null : form.tokenSize,
				numbers,
				stats: form.stats ?? null,
				maxHp,
				endsAtZero: maxHp !== null && hp.endAtZero,
				extraDamage: maxHp !== null && hp.endAtZero && hp.extraDamage,
				keep: {
					groups: { ...KEEP_ALL.groups, ...form.keep?.groups },
					items: { ...form.keep?.items },
					always: [...(form.keep?.always ?? [])],
					never: [...(form.keep?.never ?? [])],
				},
				endable: form.endable !== false,
				keepTempHpOnChange: form.keepTempHpOnChange === true,
				identifier: form.identifier ?? '',
			};
		}
	}
	return null;
}

/** The item with this identifier gave the actor's current Form. */
export function givesCurrentForm(
	actor: FormHolder | null | undefined,
	identifier: string,
): boolean {
	const current = actor ? (currentForm(actor)?.identifier ?? '') : '';
	return !!current && current === identifier;
}
