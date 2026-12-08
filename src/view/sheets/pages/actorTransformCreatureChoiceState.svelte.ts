import { isCreature } from '#utils/actorTransformation/actorTransformationRefusal.js';
import { creatureInfo, type LeveledActor } from '#utils/actorTransformation/creatureInfo.js';
import localize from '#utils/localize.js';
import {
	ACTOR_TRANSFORM_CREATURE_CHOICES,
	type ActorTransformCreatureChoice,
	type ActorTransformCreatureRef,
	type ItemActorTransformation,
} from '../../../models/activeEffect/nimbleEffectChoices.js';

const TEXT = 'NIMBLE.transformation';
const TAB = `${TEXT}.formTab`;
const HINTS: Record<ActorTransformCreatureChoice, string> = {
	one: `${TAB}.whichCreatureHint`,
	list: `${TAB}.whichCreatureHintList`,
	none: `${TAB}.whichCreatureHintNone`,
};

/** An actor, or an entry of a compendium index. */
interface FolderEntry {
	uuid: string;
	type: string;
	name: string;
	img?: string | null;
}

type FoundCreature = FolderEntry &
	LeveledActor & { system: { attributes: { sizeCategory: string } } };

interface CreatureFolder {
	type: string;
	contents: FolderEntry[];
	getSubfolders(recursive: boolean): { contents: FolderEntry[] }[];
}

type Dropped = <T>(event: DragEvent, type: 'Actor' | 'Folder') => Promise<T | null | undefined>;

interface ChoiceTab {
	transformation: () => ItemActorTransformation | null;
	set: (part: string, value: unknown) => Promise<unknown> | undefined;
	dropped: Dropped;
	found: <T>(uuid: string) => Promise<T | null>;
}

const refOf = ({ uuid, name, img }: FolderEntry): ActorTransformCreatureRef => ({
	uuid,
	name,
	img: img ?? null,
});

/** The creatures in a folder and in all its subfolders. A sidebar folder gives actors; a compendium folder gives index entries. */
function creaturesIn(folder: CreatureFolder): ActorTransformCreatureRef[] {
	return [folder, ...folder.getSubfolders(true)]
		.flatMap(({ contents }) => contents)
		.filter(isCreature)
		.map(refOf);
}

const warn = (key: string) => ui.notifications?.warn(localize(key));

/**
 * The "Which creature?" part of the Form tab: Always the same, The player chooses from a list,
 * or None with its own image and size. Each change saves at once.
 */
export function createActorTransformCreatureChoiceState({
	transformation,
	set,
	dropped,
	found,
}: ChoiceTab) {
	/** The creatures of the list that are fetched, by uuid. Null: it cannot be found. */
	let fetched = $state.raw(new Map<string, FoundCreature | null>());

	const creatures = $derived($state.snapshot(transformation()?.creatures ?? []));

	$effect(() => {
		const unknown = creatures.filter(({ uuid }) => !fetched.has(uuid));
		if (!unknown.length) return;
		let current = true;
		void Promise.all(unknown.map(({ uuid }) => found<FoundCreature>(uuid))).then((actors) => {
			if (!current) return;
			const next = new Map(fetched);
			for (const [at, { uuid }] of unknown.entries()) next.set(uuid, actors[at] ?? null);
			fetched = next;
		});
		return () => {
			current = false;
		};
	});

	async function add(refs: ActorTransformCreatureRef[]) {
		const known = new Set(creatures.map(({ uuid }) => uuid));
		const added = refs.filter(({ uuid }) => !known.has(uuid) && known.add(uuid));
		if (added.length) await set('creatures', [...creatures, ...added]);
	}

	async function dropOnList(event: DragEvent): Promise<void> {
		const folder = await dropped<CreatureFolder>(event, 'Folder');
		if (folder) {
			if (folder.type === 'Actor') await add(creaturesIn(folder));
			return;
		}
		if (folder === null) return;
		const actor = await dropped<FolderEntry>(event, 'Actor');
		if (actor === undefined) return;
		if (actor === null) warn(`${TEXT}.refusals.creatureNotFound`);
		else if (!isCreature(actor)) warn(`${TEXT}.refusals.notACreature`);
		else await add([refOf(actor)]);
	}

	return {
		get value(): ActorTransformCreatureChoice {
			return transformation()?.creatureChoice ?? 'one';
		},
		options: ACTOR_TRANSFORM_CREATURE_CHOICES.map((value) => ({
			value,
			label: localize(`${TAB}.choices.${value}`),
		})),
		get hint() {
			return localize(HINTS[this.value]);
		},
		choose(choice: ActorTransformCreatureChoice) {
			void set('creatureChoice', choice);
		},
		/** The rows of the list, with the level and size of each creature once it is fetched. */
		get list() {
			return creatures.map((ref) => {
				const actor = fetched.get(ref.uuid);
				if (actor === undefined) return { ...ref, info: '' };
				return {
					...ref,
					info: actor
						? creatureInfo(actor, actor.system.attributes.sizeCategory)
						: localize(`${TAB}.listMissing`),
				};
			});
		},
		dropOnList,
		remove(uuid: string) {
			void set(
				'creatures',
				creatures.filter((each) => each.uuid !== uuid),
			);
		},
		get none() {
			return transformation()?.none ?? null;
		},
		sizes: Object.entries(CONFIG.NIMBLE.sizeCategories as Record<string, string>).map(
			([value, key]) => ({ value, label: localize(key) }),
		),
		setNoneSize(size: string) {
			void set('none.size', size);
		},
		/** Opens the file picker of Foundry for the image of a Form with no creature. */
		pickNoneImage() {
			const picker = new foundry.applications.apps.FilePicker.implementation({
				type: 'image',
				current: transformation()?.none.img ?? undefined,
				callback: (img: string) => void set('none.img', img),
			});
			void picker.browse();
		},
	};
}
