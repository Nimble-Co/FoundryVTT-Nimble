import type { ActorTransformSettingsControls } from '#types/components/ActorTransformDialog.d.ts';
import { isCreature } from '#utils/actorTransformation/actorTransformationRefusal.js';
import {
	actorTransformPresetStore,
	type SavedActorTransformPreset,
} from '#utils/actorTransformation/actorTransformPresetStore.js';
import { creatureInfo } from '#utils/actorTransformation/creatureInfo.js';
import { droppedData } from '#utils/documents/droppedData.js';
import localize from '#utils/localize.js';
import { actorTransformPresetChoice } from '#view/components/actorTransformation/actorTransformPresetChoice.js';
import { actorTransformSettingsLines } from '#view/components/actorTransformation/actorTransformSettingsLines.js';
import {
	type ActorTransformSettings,
	DEFAULT_NO_CREATURE_LOOK,
	FIRST_ACTOR_TRANSFORM_PRESET,
	type ItemActorTransformation,
	KEEP_GROUPS,
	type KeptItem,
	noFeaturesToChoose,
	SHIPPED_ACTOR_TRANSFORM_PRESETS,
} from '../../../models/activeEffect/nimbleEffectChoices.js';
import { createActorTransformCreatureChoiceState } from './actorTransformCreatureChoiceState.svelte.ts';
import { createActorTransformFeatureChoiceState } from './actorTransformFeatureChoiceState.svelte.ts';

const TEXT = 'NIMBLE.transformation';
const TAB = `${TEXT}.formTab`;
const PATH = 'system.transformation';
/** The tab shows the groups of a hero. */
const HERO_GROUPS = KEEP_GROUPS.filter((group) => group !== 'monsterAbilities');
/** Fields of an item's data that the copy in More abilities does not keep. */
const NOT_COPIED = ['_id', '_stats', 'folder', 'sort', 'ownership'] as const;

export type KeepList = 'always' | 'never';

/** The effect, as the tab reads and writes it. */
export interface ActorTransformTabEffect {
	parent?: { documentName?: string } | null;
	reactive: { system: unknown };
	update(data: Record<string, unknown>): Promise<unknown>;
}

interface DroppedCreature {
	uuid: string;
	type: string;
	name: string;
	img?: string | null;
	levels?: { character?: number };
	system: { attributes: { sizeCategory: string }; details?: { level?: unknown } };
}

interface DroppedItem {
	uuid: string;
	name: string;
	img?: string | null;
	system?: { identifier?: string };
	toObject(): { type: string } & Record<string, unknown>;
}

async function found<T>(uuid: unknown): Promise<T | null> {
	try {
		return ((await fromUuid(uuid as never)) as T | null) ?? null;
	} catch {
		return null;
	}
}

const warn = (key: string, data?: Record<string, string>) =>
	ui.notifications?.warn(localize(key, data));

/**
 * The Form tab of an effect on an item: whether the effect is a transformation, its creature, and
 * the settings of the Form that it makes. Each change saves at once. Call it while the component
 * starts.
 */
export function createEffectActorTransformTabState(
	getEffect: () => ActorTransformTabEffect,
	getEditable: () => boolean,
) {
	const saved: SavedActorTransformPreset[] = actorTransformPresetStore.list();
	/** The preset that the author chose last. It stays chosen while the settings agree with it. */
	let chosen = $state<string>(FIRST_ACTOR_TRANSFORM_PRESET);
	let advanced = $state(false);
	/** The creature that the stored uuid gives, once it is fetched. Null: it cannot be found. */
	let resolved = $state.raw<{ uuid: string; actor: DroppedCreature | null } | null>(null);

	const transformation = $derived(
		((getEffect().reactive.system as { transformation?: ItemActorTransformation | null })
			.transformation ?? null) as ItemActorTransformation | null,
	);
	const creature = $derived(transformation?.creature ?? null);

	$effect(() => {
		const uuid = creature?.uuid;
		if (!uuid) return;
		let current = true;
		void found<DroppedCreature>(uuid).then((actor) => {
			if (current) resolved = { uuid, actor };
		});
		return () => {
			current = false;
		};
	});

	const presetChoice = $derived(
		transformation
			? actorTransformPresetChoice({
					settings: transformation,
					chosen,
					saved,
					descriptionOf: (id) => localize(`${TAB}.presets.${id}`),
					canDelete: false,
				})
			: null,
	);
	const preset = $derived(presetChoice?.preset ?? '');
	const presetList = $derived(presetChoice?.list ?? []);

	const lines = $derived.by(() => {
		if (!transformation) return null;
		const names = { own: localize(`${TAB}.actor`), form: localize(`${TAB}.creature`) };
		return actorTransformSettingsLines({
			look: transformation.look,
			numbers: transformation.numbers,
			hp: transformation.hp,
			keepAtEnd: transformation.keepAtEnd,
			abilities: transformation.abilities,
			names,
			lookLabels: {
				names: {
					own: localize(`${TAB}.look.own`),
					form: localize(`${TAB}.look.form`),
					both: localize(`${TAB}.look.both`),
				},
				parts: { own: localize(`${TAB}.look.own`), form: localize(`${TAB}.look.form`) },
			},
			hero: true,
			creatureIsHero: false,
			keep: { groups: transformation.keep, shown: [...HERO_GROUPS], items: null, open: {} },
			known: null,
		});
	});

	const creatureBox = $derived.by(() => {
		if (!creature) return null;
		const fetched = resolved?.uuid === creature.uuid ? resolved : null;
		return {
			name: creature.name,
			img: creature.img ?? undefined,
			info: fetched?.actor
				? creatureInfo(fetched.actor, fetched.actor.system.attributes.sizeCategory)
				: '',
			missing: !!fetched && !fetched.actor,
		};
	});

	function write(data: Record<string, unknown>): Promise<unknown> | undefined {
		if (!getEditable()) return undefined;
		return getEffect().update(data);
	}

	const set = (part: string, value: unknown) => write({ [`${PATH}.${part}`]: value });

	function settingsOf(next: ActorTransformSettings) {
		return {
			look: { ...next.look },
			numbers: { ...next.numbers },
			hp: { ...next.hp },
			keepAtEnd: { ...next.keepAtEnd },
			keep: { ...next.keep },
			abilities: { ...next.abilities },
		};
	}

	/**
	 * The dropped document of `type`: undefined when the drop is not one, null when it cannot be
	 * found. Stops the drop from reaching the sheet.
	 */
	async function dropped<T>(
		event: DragEvent,
		type: 'Actor' | 'Item' | 'Folder',
	): Promise<T | null | undefined> {
		const data = droppedData(event.dataTransfer, type);
		if (!data || !getEditable()) return undefined;
		event.preventDefault();
		event.stopPropagation();
		return found<T>(data.uuid);
	}

	async function dropCreature(event: DragEvent): Promise<void> {
		const actor = await dropped<DroppedCreature>(event, 'Actor');
		if (actor === undefined) return;
		if (actor === null) {
			warn(`${TEXT}.refusals.creatureNotFound`);
			return;
		}
		if (!isCreature(actor)) {
			warn(`${TEXT}.refusals.notACreature`);
			return;
		}
		await set('creature', { uuid: actor.uuid, name: actor.name, img: actor.img ?? null });
	}

	/** An item goes in one keep list and out of the other. It needs an identifier to match the actor's items. */
	async function dropKept(list: KeepList, event: DragEvent): Promise<void> {
		const item = await dropped<DroppedItem>(event, 'Item');
		if (!item || !transformation) return;
		const identifier = item.system?.identifier ?? '';
		if (!identifier) {
			warn(`${TAB}.noIdentifier`, { name: item.name });
			return;
		}
		const kept: KeptItem = { identifier, name: item.name, img: item.img ?? null, uuid: item.uuid };
		const other: KeepList = list === 'always' ? 'never' : 'always';
		const without = (items: KeptItem[]) => items.filter((each) => each.identifier !== identifier);
		await write({
			[`${PATH}.${list}`]: [...without(transformation[list]), kept],
			[`${PATH}.${other}`]: without(transformation[other]),
		});
	}

	async function dropMoreAbility(event: DragEvent): Promise<void> {
		const item = await dropped<DroppedItem>(event, 'Item');
		if (!item || !transformation) return;
		const data = item.toObject();
		for (const field of NOT_COPIED) delete data[field];
		await set('moreAbilities', [...transformation.moreAbilities, data]);
	}

	const choice = createActorTransformCreatureChoiceState({
		transformation: () => transformation,
		set,
		dropped,
		found,
	});

	const features = createActorTransformFeatureChoiceState({
		transformation: () => transformation,
		set,
		dropped,
	});

	const controls: ActorTransformSettingsControls = {
		tick(row, box, ticked) {
			void set(`numbers.${row}`, ticked ? box : 'form');
		},
		chooseMaxHp(value) {
			void set('hp.max', value);
		},
		setFormula(formula) {
			void set('hp.formula', formula);
		},
		setEndAtZero(on) {
			void set('hp.endAtZero', on);
		},
		setExtraDamage(on) {
			void set('hp.extraDamage', on);
		},
		keepGroup(group, kept) {
			void set(`keep.${group}`, kept);
		},
		tickAbility(kind, on) {
			void set(`abilities.${kind}`, on);
		},
		/** A whole number of actions, 0 or more. */
		setActionCost(cost) {
			if (Number.isFinite(cost)) void set('abilities.actionCost', Math.max(0, Math.floor(cost)));
		},
		choose(part, value) {
			void set(`look.${part}`, value);
		},
		keepAtEnd(value, kept) {
			void set(`keepAtEnd.${value}`, kept);
		},
	};

	return {
		get editable() {
			return getEditable();
		},
		/** On when the effect is a transformation. */
		get on() {
			return !!transformation;
		},
		get creature() {
			return creatureBox;
		},
		get advanced() {
			return advanced;
		},
		/** The id of the preset that the settings agree with, or `custom`. */
		get preset() {
			return preset;
		},
		get presets() {
			return presetList;
		},
		get presetName() {
			return presetList.find(({ checked }) => checked)?.name ?? '';
		},
		/** The Advanced parts, or null when the effect is not a transformation. */
		get parts() {
			return lines;
		},
		get endable() {
			return transformation?.endable ?? true;
		},
		get keepTempHpOnChange() {
			return transformation?.keepTempHpOnChange ?? false;
		},
		get always() {
			return transformation?.always ?? [];
		},
		get never() {
			return transformation?.never ?? [];
		},
		get moreAbilities() {
			return (transformation?.moreAbilities ?? []).map((data) => ({
				name: String(data.name ?? ''),
				img: typeof data.img === 'string' ? data.img : undefined,
			}));
		},
		controls,
		/** Which creature: one, a list, or none. */
		choice,
		/** Features to choose: none, a feature group, or a list. */
		features,
		/** On: the settings of the first preset and no creature. Off: the effect is not a transformation. */
		setOn(on: boolean) {
			if (!on) {
				void write({ [PATH]: null });
				return;
			}
			chosen = FIRST_ACTOR_TRANSFORM_PRESET;
			const transformation: ItemActorTransformation = {
				...settingsOf(SHIPPED_ACTOR_TRANSFORM_PRESETS[FIRST_ACTOR_TRANSFORM_PRESET]),
				creatureChoice: 'one',
				creature: null,
				creatures: [],
				none: { ...DEFAULT_NO_CREATURE_LOOK },
				always: [],
				never: [],
				moreAbilities: [],
				endable: true,
				keepTempHpOnChange: false,
				features: noFeaturesToChoose(),
			};
			void write({ [PATH]: transformation });
		},
		choosePreset(id: string) {
			const next = presetChoice?.settingsOf(id);
			if (!next) return;
			chosen = id;
			const settings = settingsOf(next);
			void write(
				Object.fromEntries(
					Object.entries(settings).map(([part, value]) => [`${PATH}.${part}`, value]),
				),
			);
		},
		setEndable(on: boolean) {
			void set('endable', on);
		},
		setKeepTempHpOnChange(on: boolean) {
			void set('keepTempHpOnChange', on);
		},
		toggleAdvanced() {
			advanced = !advanced;
		},
		dropCreature,
		clearCreature() {
			void set('creature', null);
		},
		dropKept,
		removeKept(list: KeepList, identifier: string) {
			if (!transformation) return;
			void set(
				list,
				transformation[list].filter((each) => each.identifier !== identifier),
			);
		},
		dropMoreAbility,
		removeMoreAbility(index: number) {
			if (!transformation) return;
			void set(
				'moreAbilities',
				transformation.moreAbilities.filter((_data, at) => at !== index),
			);
		},
	};
}
