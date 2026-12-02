import type {
	ItemTransformation,
	KeptItem,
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

/**
 * Turns `actor` into the creature of an item's transformation effect. `effect` is the copy of that
 * effect that becomes the Form. Gives the new Form, or why the actor did not transform.
 */
export async function transformWithEffect(
	actor: TransformingActor,
	settings: ItemTransformation,
	effect: FormEffectData,
	options: Record<string, unknown> = {},
): Promise<EffectTransformation | null> {
	const uuid = settings.creature?.uuid;
	const creature = uuid ? ((await fromUuid(uuid as never)) as FormCreature | null) : null;
	if (!creature) return { refused: transformationRefusal(actor, null) ?? 'creatureNotFound' };
	const refused = await startTransformation(actor, {
		creature,
		look: settings.look,
		numbers: settings.numbers,
		hp: settings.hp,
		keepAtEnd: settings.keepAtEnd,
		keep: {
			groups: settings.keep,
			always: identifiers(settings.always ?? []),
			never: identifiers(settings.never ?? []),
		},
		abilities: settings.abilities,
		moreAbilities: settings.moreAbilities ?? [],
		endable: settings.endable,
		effect,
		options,
	});
	if (refused) return { refused };
	const form = currentForm(actor);
	return form ? { formId: form.effectId, form: form.name } : null;
}
