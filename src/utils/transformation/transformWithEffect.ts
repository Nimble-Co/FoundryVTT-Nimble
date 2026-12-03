import {
	type FormFeatureChoice,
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

/** Fields of an item's data that its copy in the Form does not keep. */
const NOT_COPIED = ['_id', '_stats', 'folder', 'sort', 'ownership'] as const;

interface ListItem {
	toObject(): { type: string } & Record<string, unknown>;
}

/** The data of the chosen items of the list that can be found. */
async function chosenListItems(features: FormFeatureChoice, chosen: Set<string>) {
	const found = await Promise.all(
		features.items
			.filter(({ uuid }) => chosen.has(uuid))
			.map(({ uuid }) => (fromUuid(uuid as never) as Promise<ListItem | null>).catch(() => null)),
	);
	return found.flatMap((item) => {
		if (!item) return [];
		const data = item.toObject();
		for (const field of NOT_COPIED) delete data[field];
		return [data];
	});
}

/**
 * The chosen features of the Form: the items of its list, for each creature, and the ids of the
 * features of its group, only when the Form goes on the user.
 */
async function chosenFeaturesOf(features: FormFeatureChoice | undefined, onUser: boolean) {
	const chosen = new Set(features?.chosen ?? []);
	if (!features || !chosen.size) return { listItems: [], ownIds: [] };
	if (features.from === 'list')
		return { listItems: await chosenListItems(features, chosen), ownIds: [] };
	const ownIds =
		features.from === 'group' && onUser
			? [...chosen].map((uuid) => uuid.split('.').at(-1) ?? '')
			: [];
	return { listItems: [], ownIds };
}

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
 * actor, the new Form ends its current one. Gives the new Form, or why the actor did not transform.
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
		features,
		moreAbilities = [],
		...shared
	} = settings;
	const noCreature = creatureChoice === 'none';
	const creature = noCreature
		? null
		: await creatureOf({ creatureChoice, creature: one, creatures });
	if (typeof creature === 'string') {
		return { refused: transformationRefusal(actor, undefined, { change }) ?? creature };
	}
	const { listItems, ownIds } = await chosenFeaturesOf(features, change);
	const refused = await startTransformation(actor, {
		...shared,
		moreAbilities: [...moreAbilities, ...listItems],
		chosenFeatures: ownIds,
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
