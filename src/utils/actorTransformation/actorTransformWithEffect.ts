import {
	type ActorTransformFeatureChoice,
	type ItemActorTransformation,
	type KeptItem,
	LOOK_ONLY_NUMBERS,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import {
	type ActorTransformationRefusal,
	actorTransformationRefusal,
} from './actorTransformationRefusal.js';
import { currentActorTransform } from './currentActorTransform.js';
import { foundActorTransformCreatures } from './foundActorTransformCreatures.js';
import {
	type ActorTransformCreature,
	type ActorTransformEffectData,
	startActorTransformation,
	type TransformingActor,
} from './startActorTransformation.js';

export type EffectActorTransformation =
	| { formId: string; form: string }
	| { refused: ActorTransformationRefusal };

const identifiers = (items: readonly KeptItem[]) => items.map(({ identifier }) => identifier);

/** Fields of an item's data that its copy in the Form does not keep. */
const NOT_COPIED = ['_id', '_stats', 'folder', 'sort', 'ownership'] as const;

interface ListItem {
	toObject(): { type: string } & Record<string, unknown>;
}

/** The data of the chosen items of the list that can be found. */
async function chosenListItems(features: ActorTransformFeatureChoice, chosen: Set<string>) {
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
 * The chosen features of the Form: the items of its list, for each creature, and the uuids of the
 * features of its group, only when the Form goes on the user.
 */
async function chosenFeaturesOf(
	features: ActorTransformFeatureChoice | undefined,
	onUser: boolean,
) {
	const chosen = new Set(features?.chosen ?? []);
	if (features?.from === 'list') {
		return { listItems: await chosenListItems(features, chosen), own: [] };
	}
	return { listItems: [], own: features?.from === 'group' && onUser ? [...chosen] : [] };
}

/**
 * The one creature of the Form. A list with more than one creature that can be found needs the
 * user's choice, which a card gives as `one`.
 */
async function creatureOf(
	choice: Parameters<typeof foundActorTransformCreatures>[0],
): Promise<ActorTransformCreature | ActorTransformationRefusal> {
	const found = await foundActorTransformCreatures<ActorTransformCreature>(choice);
	if (found.length > 1) return 'noCreatureChosen';
	return found[0]?.actor ?? 'creatureNotFound';
}

/**
 * Turns `actor` into the creature of an item's transformation effect: its one creature, the one of
 * its list that can be found or that the user chose, or no creature. `effect` is the copy of that
 * effect that becomes the Form, and `identifier` names the item that gave it. When the user is the
 * actor, the new Form ends its current one. Gives the new Form, or why the actor did not transform.
 */
export async function actorTransformWithEffect(
	actor: TransformingActor,
	settings: ItemActorTransformation,
	effect: ActorTransformEffectData,
	{
		options = {},
		userUuid = null,
		identifier = '',
	}: { options?: Record<string, unknown>; userUuid?: string | null; identifier?: string } = {},
): Promise<EffectActorTransformation | null> {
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
		return { refused: actorTransformationRefusal(actor, undefined, { change }) ?? creature };
	}
	const { listItems, own } = await chosenFeaturesOf(features, change);
	const refused = await startActorTransformation(actor, {
		...shared,
		moreAbilities: [...moreAbilities, ...listItems],
		chosenFeatures: own,
		...(noCreature ? { numbers: LOOK_ONLY_NUMBERS, none } : {}),
		creature,
		keep: { groups: keep, always: identifiers(always ?? []), never: identifiers(never ?? []) },
		effect,
		options,
		change,
		identifier,
	});
	if (refused) return { refused };
	const form = currentActorTransform(actor);
	return form ? { formId: form.effectId, form: form.name } : null;
}
