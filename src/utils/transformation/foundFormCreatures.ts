import type {
	FormCreatureRef,
	ItemTransformation,
} from '../../models/activeEffect/nimbleEffectChoices.js';

export type FormCreatureChoiceOf = Pick<
	ItemTransformation,
	'creatureChoice' | 'creature' | 'creatures'
>;

async function actorOf<Actor>(uuid: string): Promise<Actor | null> {
	try {
		return ((await fromUuid(uuid as never)) as Actor | null) ?? null;
	} catch {
		return null;
	}
}

/**
 * The creatures of a Form that can be found, with their actors: its one creature, or those of its
 * list. A Form with no creature has none.
 */
export async function foundFormCreatures<Actor>({
	creatureChoice,
	creature,
	creatures,
}: FormCreatureChoiceOf): Promise<{ ref: FormCreatureRef; actor: Actor }[]> {
	if (creatureChoice === 'none') return [];
	const refs = creatureChoice === 'list' ? creatures : creature ? [creature] : [];
	const actors = await Promise.all(refs.map(({ uuid }) => actorOf<Actor>(uuid)));
	return refs.flatMap((ref, at) => {
		const actor = actors[at];
		return actor ? [{ ref, actor }] : [];
	});
}
