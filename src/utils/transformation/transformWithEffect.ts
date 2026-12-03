import {
	type FormCreatureRef,
	type ItemTransformation,
	type KeptItem,
	LOOK_ONLY_NUMBERS,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import { currentForm } from './currentForm.js';
import {
	type FormCreature,
	type FormEffectData,
	startTransformation,
	type TransformingActor,
} from './startTransformation.js';
import { type TransformationRefusal, transformationRefusal } from './transformationRefusal.js';

export type EffectTransformation =
	| { formId: string; form: string }
	| { refused: TransformationRefusal };

const identifiers = (items: readonly KeptItem[]) => items.map(({ identifier }) => identifier);

/** The first of the creatures that can be found. A creature that is gone is left out. */
async function firstFound(creatures: readonly FormCreatureRef[]): Promise<FormCreature | null> {
	for (const { uuid } of creatures) {
		const found = uuid ? ((await fromUuid(uuid as never)) as FormCreature | null) : null;
		if (found) return found;
	}
	return null;
}

/**
 * Turns `actor` into the creature of an item's transformation effect: its one creature, the first
 * of its list that can be found (a card gives the chosen one as `one`), or no creature. `effect` is
 * the copy of that effect that becomes the Form. Gives the new Form, or why the actor did not
 * transform.
 */
export async function transformWithEffect(
	actor: TransformingActor,
	settings: ItemTransformation,
	effect: FormEffectData,
	options: Record<string, unknown> = {},
): Promise<EffectTransformation | null> {
	const {
		creatureChoice = 'one',
		creature: one,
		creatures = [],
		none,
		keep,
		always,
		never,
		...shared
	} = settings;
	const noCreature = creatureChoice === 'none';
	const creature = noCreature
		? null
		: await firstFound(creatureChoice === 'list' ? creatures : one ? [one] : []);
	if (!noCreature && !creature) {
		return { refused: transformationRefusal(actor, null) ?? 'creatureNotFound' };
	}
	const refused = await startTransformation(actor, {
		...shared,
		...(noCreature ? { numbers: LOOK_ONLY_NUMBERS, none } : {}),
		creature,
		keep: { groups: keep, always: identifiers(always ?? []), never: identifiers(never ?? []) },
		effect,
		options,
	});
	if (refused) return { refused };
	const form = currentForm(actor);
	return form ? { formId: form.effectId, form: form.name } : null;
}
