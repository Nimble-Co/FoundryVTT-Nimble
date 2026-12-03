import localize from '#utils/localize.js';
import { isCreature } from '#utils/transformation/transformationRefusal.js';
import { creatureInfo, type LeveledActor } from '#view/components/transformation/creatureInfo.js';
import {
	FORM_CREATURE_CHOICES,
	type FormCreatureChoice,
	type FormCreatureRef,
	type ItemTransformation,
} from '../../../models/activeEffect/nimbleEffectChoices.js';

const TEXT = 'NIMBLE.transformation';
const TAB = `${TEXT}.formTab`;
const SIZES = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'] as const;
const HINTS: Record<FormCreatureChoice, string> = {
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
	transformation: () => ItemTransformation | null;
	set: (part: string, value: unknown) => Promise<unknown> | undefined;
	dropped: Dropped;
	found: <T>(uuid: string) => Promise<T | null>;
}

const refOf = ({ uuid, name, img }: FolderEntry): FormCreatureRef => ({
	uuid,
	name,
	img: img ?? null,
});

/** The creatures in a folder and in all its subfolders. A sidebar folder gives actors; a compendium folder gives index entries. */
function creaturesIn(folder: CreatureFolder): FormCreatureRef[] {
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
export function createFormCreatureChoiceState({ transformation, set, dropped, found }: ChoiceTab) {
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

	const setNoneImage = (img: string) => void set('none.img', img);

	async function add(refs: FormCreatureRef[]) {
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
		get value(): FormCreatureChoice {
			return transformation()?.creatureChoice ?? 'one';
		},
		options: FORM_CREATURE_CHOICES.map((value) => ({
			value,
			label: localize(`${TAB}.choices.${value}`),
		})),
		get hint() {
			return localize(HINTS[this.value]);
		},
		choose(choice: FormCreatureChoice) {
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
		sizes: SIZES.map((value) => ({ value, label: localize(`NIMBLE.sizeCategories.${value}`) })),
		setNoneSize(size: string) {
			void set('none.size', size);
		},
		setNoneImage,
		/** Opens the file picker of Foundry for the image of a Form with no creature. */
		pickNoneImage() {
			const picker = new foundry.applications.apps.FilePicker.implementation({
				type: 'image',
				current: transformation()?.none.img ?? undefined,
				callback: setNoneImage,
			});
			void picker.browse();
		},
	};
}
