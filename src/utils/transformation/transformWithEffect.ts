import {
	type ItemTransformation,
	type KeptItem,
	LOOK_ONLY_NUMBERS,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import { currentForm } from './currentForm.js';
import { foundFormCreatures } from './foundFormCreatures.js';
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

/**
 * The one creature of the Form. A list with more than one creature that can be found needs the
 * user's choice, which a card gives as `one`.
 */
async function creatureOf(
	choice: Parameters<typeof foundFormCreatures>[0],
): Promise<FormCreature | TransformationRefusal> {
	const found = await foundFormCreatures<FormCreature>(choice);
	if (found.length > 1) return 'noCreatureChosen';
	return found[0]?.actor ?? 'creatureNotFound';
}

/**
 * Turns `actor` into the creature of an item's transformation effect: its one creature, the one of
 * its list that can be found or that the user chose, or no creature. `effect` is the copy of that
 * effect that becomes the Form, and `identifier` names the item that gave it. When the user is the
 * actor, the new Form ends its current one. Gives
 * the new Form, or why the actor did not transform.
 */
export async function transformWithEffect(
	actor: TransformingActor,
	settings: ItemTransformation,
	effect: FormEffectData,
	{
		options = {},
		userUuid = null,
		identifier = '',
	}: { options?: Record<string, unknown>; userUuid?: string | null; identifier?: string } = {},
): Promise<EffectTransformation | null> {
	const change = userUuid === actor.uuid;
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
		: await creatureOf({ creatureChoice, creature: one, creatures });
	if (typeof creature === 'string') {
		return { refused: transformationRefusal(actor, undefined, { change }) ?? creature };
	}
	const refused = await startTransformation(actor, {
		...shared,
		...(noCreature ? { numbers: LOOK_ONLY_NUMBERS, none } : {}),
		creature,
		keep: { groups: keep, always: identifiers(always ?? []), never: identifiers(never ?? []) },
		effect,
		options,
		change,
		identifier,
	});
	if (refused) return { refused };
	const form = currentForm(actor);
	return form ? { formId: form.effectId, form: form.name } : null;
}
