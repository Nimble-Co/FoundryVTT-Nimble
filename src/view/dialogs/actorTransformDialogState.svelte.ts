import type { TransformableActor } from '#types/actorTransformation.d.ts';
import type {
	ActorTransformDialogProps,
	ActorTransformResult,
	ActorTransformSettingsPart,
} from '#types/components/ActorTransformDialog.d.ts';
import { actorNumbers } from '#utils/actorTransformation/actorNumbers.js';
import { actorTransformAbilityKindOf } from '#utils/actorTransformation/actorTransformAbilityKind.js';
import { actorTransformationRefusal } from '#utils/actorTransformation/actorTransformationRefusal.js';
import { actorTransformMaxHp } from '#utils/actorTransformation/actorTransformMaxHp.js';
import { actorTransformIdOf } from '#utils/actorTransformation/actorTransformPart.js';
import {
	actorTransformPresetStore,
	type SavedActorTransformPreset,
} from '#utils/actorTransformation/actorTransformPresetStore.js';
import { creatureInfo } from '#utils/actorTransformation/creatureInfo.js';
import { creatureStats } from '#utils/actorTransformation/creatureStats.js';
import { keepGroupOf } from '#utils/actorTransformation/keepGroupOf.js';
import { resolveActorTransformNumbers } from '#utils/actorTransformation/resolveActorTransformNumbers.js';
import type { UsableItem } from '#utils/actorTransformation/unusableReason.js';
import { warnRefusal } from '#utils/actorTransformation/warnRefusal.js';
import { droppedData } from '#utils/documents/droppedData.js';
import localize from '#utils/localize.js';
import { signedNumber } from '#utils/signedNumber.js';
import { actorTransformAdvancedRows } from '#view/components/actorTransformation/actorTransformAdvancedRows.js';
import { actorTransformPresetChoice } from '#view/components/actorTransformation/actorTransformPresetChoice.js';
import { actorTransformSettingsLines } from '#view/components/actorTransformation/actorTransformSettingsLines.js';
import {
	ACTOR_TRANSFORM_NUMBER_ROWS,
	type ActorTransformAbilities,
	type ActorTransformAbilityKind,
	type ActorTransformHpChoices,
	type ActorTransformKeep,
	type ActorTransformKeepAtEnd,
	type ActorTransformLook,
	type ActorTransformNumberChoices,
	type ActorTransformNumberRow,
	type ActorTransformSettings,
	FIRST_ACTOR_TRANSFORM_PRESET,
	KEEP_GROUPS,
	type KeepGroup,
	SAVE_KEYS,
	SHIPPED_ACTOR_TRANSFORM_PRESETS,
	SPEED_TYPES,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import { actorTransformNumberTexts } from './actorTransformNumberTexts.js';
import { askPresetName } from './askPresetName.js';

const LOOK = 'NIMBLE.transformation.look';
const NUMBERS = 'NIMBLE.transformation.numbers';
const HP = 'NIMBLE.transformation.hp';
const PRESETS = 'NIMBLE.transformation.presets';
const SUMMARY = 'NIMBLE.transformation.summary';

const isGM = () => game.user?.isGM === true;

/** "None", "1 item" or "3 items" */
function itemCount(count: number): string {
	if (count === 0) return localize(`${NUMBERS}.none`);
	if (count === 1) return localize(`${SUMMARY}.oneItem`);
	return localize(`${SUMMARY}.items`, { count: String(count) });
}
type OwnItem = UsableItem & { id: string; name: string };

/** The actor's items by group. Class and subclass items always stay, and the parts of a Form end with it. */
function itemsByGroup(items: Iterable<unknown>): Map<KeepGroup, OwnItem[]> {
	const byGroup = new Map<KeepGroup, OwnItem[]>();
	for (const item of items as Iterable<OwnItem>) {
		const group = keepGroupOf(item);
		if (!group || actorTransformIdOf(item)) continue;
		byGroup.set(group, [...(byGroup.get(group) ?? []), item]);
	}
	return byGroup;
}

/** A hero has every hero group, and monster abilities only with some. A monster has its abilities first. */
function shownGroups(hero: boolean, byGroup: Map<KeepGroup, OwnItem[]>): KeepGroup[] {
	const others = KEEP_GROUPS.filter((group) => group !== 'monsterAbilities');
	if (hero) return byGroup.has('monsterAbilities') ? [...others, 'monsterAbilities'] : others;
	return ['monsterAbilities', ...others.filter((group) => byGroup.has(group))];
}

export function createActorTransformDialogState(getProps: () => ActorTransformDialogProps) {
	const first = SHIPPED_ACTOR_TRANSFORM_PRESETS[FIRST_ACTOR_TRANSFORM_PRESET];
	let creature = $state.raw<TransformableActor | null>(getProps().creature ?? null);
	let look = $state<ActorTransformLook>({ ...first.look });
	let numbers = $state<ActorTransformNumberChoices>({ ...first.numbers });
	let hp = $state<ActorTransformHpChoices>({ ...first.hp });
	let keptAtEnd = $state<ActorTransformKeepAtEnd>({ ...first.keepAtEnd });
	let keepChoices = $state<ActorTransformKeep>({ groups: { ...first.keep }, items: {} });
	let abilities = $state<ActorTransformAbilities>({ ...first.abilities });
	let saved = $state.raw<SavedActorTransformPreset[]>(actorTransformPresetStore.list());
	/** The preset that the player chose last. It stays chosen while the settings agree with it. */
	let chosen = $state<string>(FIRST_ACTOR_TRANSFORM_PRESET);
	let openGroups = $state<Partial<Record<KeepGroup, boolean>>>({});
	let openRow = $state<ActorTransformSettingsPart | null>(null);

	const actor = $derived(getProps().actor);
	const own = $derived({
		name: actor.name,
		img: actor.img,
		info: creatureInfo(actor, actor.system.attributes.sizeCategory),
	});

	/** The stored data, as in the Form: a transformed creature shows its Form's look and size. */
	const stored = $derived(creature?.toObject() ?? null);
	const shown = $derived(
		creature && stored
			? {
					name: stored.name,
					img: stored.img ?? undefined,
					info: creatureInfo(creature, stored.system.attributes.sizeCategory),
				}
			: null,
	);
	const form = $derived(shown?.name ?? localize('NIMBLE.transformation.creature'));

	const stats = $derived(stored ? creatureStats(stored.system) : null);
	/** A row stays Keep when the creature gives no number for it, as a hero gives no armor or saves. */
	const locked = (row: ActorTransformNumberRow) => {
		const given: Partial<Record<ActorTransformNumberRow, unknown>> | null = stats;
		return given?.[row] === null;
	};
	const choices = $derived(
		Object.fromEntries(
			ACTOR_TRANSFORM_NUMBER_ROWS.map((row) => [row, locked(row) ? 'keep' : numbers[row]]),
		) as ActorTransformNumberChoices,
	);

	/** The actor's own HP, and the maximum HP of the Form when it does not keep them. */
	const ownHp = $derived(actor.system.attributes.hp ?? null);
	const maxHp = $derived(
		stats && choices.hp === 'form' ? actorTransformMaxHp(actor, stats.hp, hp) : null,
	);
	/** The extra damage goes on only when the Form ends at 0 HP. */
	const hpChoices = $derived({ ...hp, extraDamage: hp.endAtZero && hp.extraDamage });
	const hpResult = $derived(
		choices.hp === 'keep' ? ownHp : maxHp === null ? null : { value: maxHp, max: maxHp },
	);

	/** The numbers as the Form will have them, or the actor's own before there is a creature. */
	const resolved = $derived(
		stats
			? resolveActorTransformNumbers(actorNumbers(actor.system), stats, choices)
			: actorNumbers(actor.system),
	);
	const sizeCategory = $derived(
		(choices.size === 'form' && stored ? stored.system : actor.system).attributes.sizeCategory,
	);
	const texts = $derived(
		actorTransformNumberTexts(resolved, sizeCategory, stats ? hpResult : ownHp),
	);
	const results = $derived(stats ? texts : null);

	const byGroup = $derived(itemsByGroup(actor.items));

	/** A hero has no monster armor, and as the creature it gives no abilities. */
	const creatureIsHero = $derived(!!stats && !stats.armor);

	const lines = $derived.by(() => {
		const names = { own: own.name, form };
		const hero = actor.type === 'character';
		return actorTransformSettingsLines({
			look,
			numbers: choices,
			hp,
			keepAtEnd: keptAtEnd,
			abilities,
			names,
			lookLabels: {
				names: { ...names, both: localize(`${LOOK}.both`, { name: own.name, form }) },
				parts: {
					own: localize(`${LOOK}.of`, { name: own.name }),
					form: localize(`${LOOK}.of`, { name: form }),
				},
			},
			hero,
			creatureIsHero,
			keep: {
				groups: keepChoices.groups,
				shown: shownGroups(hero, byGroup),
				items: new Map(
					[...byGroup].map(([group, items]) => [
						group,
						items.map(({ id, name }) => ({
							id,
							name,
							kept: keepChoices.items[id] ?? keepChoices.groups[group],
						})),
					]),
				),
				open: openGroups,
			},
			known: {
				creatureHp: stats?.hp ?? null,
				hasCreature: !!stats,
				ownHp,
				maxHp,
				results,
				locked,
			},
		});
	});

	const noMax = $derived(!!lines.hpPart && maxHp === null);

	const settings = $derived<ActorTransformSettings>({
		look,
		numbers,
		hp,
		keepAtEnd: keptAtEnd,
		keep: keepChoices.groups,
		abilities,
	});

	const presetChoice = $derived(
		actorTransformPresetChoice({
			settings,
			chosen,
			saved,
			custom: Object.keys(keepChoices.items).length > 0,
			descriptionOf: (id) => localize(`${PRESETS}.${id}.description`),
			canDelete: isGM(),
		}),
	);
	const preset = $derived(presetChoice.preset);
	const presetList = $derived(presetChoice.list);

	/** The items that are Unusable with the ticks: a single tick wins over its group. */
	const unusableCount = $derived(
		[...byGroup].reduce(
			(count, [group, items]) =>
				count +
				items.filter(({ id }) => !(keepChoices.items[id] ?? keepChoices.groups[group])).length,
			0,
		),
	);

	/** The names of the abilities that the Form gives. An attack sequence is a heading over its actions. */
	const givenAbilities = $derived.by((): string | null => {
		if (!stored || !stats) return null;
		const given = creatureIsHero
			? []
			: (stored.items as { type: string; name: string; system?: { subtype?: string } }[]).filter(
					(item) => {
						const kind = actorTransformAbilityKindOf(item);
						return !!kind && abilities[kind] && item.system?.subtype !== 'attackSequence';
					},
				);
		return (
			given.map(({ name }) => name.replace(/\.$/, '')).join(', ') || localize(`${NUMBERS}.none`)
		);
	});

	const result = $derived<ActorTransformResult>({
		heading: shown ? localize(`${SUMMARY}.heading`, { name: own.name, creature: form }) : own.name,
		info: shown?.info ?? own.info,
		img: shown?.img ?? null,
		hp: stats ? hpResult : ownHp && { value: ownHp.value, max: ownHp.max },
		armor: texts.armor,
		speeds: SPEED_TYPES.filter((type) => type === 'walk' || resolved.speeds[type] > 0).map(
			(type) => ({
				label: localize(`${NUMBERS}.speedNames.${type}`),
				value: resolved.speeds[type],
			}),
		),
		size: texts.size,
		saves: SAVE_KEYS.map((key) => ({
			key,
			label: localize(`${NUMBERS}.saveNames.${key}`),
			mod: signedNumber(resolved.saves[key].mod),
			rollMode: resolved.saves[key].rollMode,
		})),
		abilities: givenAbilities,
		unusable: itemCount(unusableCount),
	});

	const advancedRows = $derived(
		stats
			? actorTransformAdvancedRows({
					parts: lines,
					creature: form,
					unusable: itemCount(unusableCount),
				})
			: [],
	);

	function applySettings(next: ActorTransformSettings) {
		look = { ...next.look };
		numbers = { ...next.numbers };
		hp = { ...next.hp };
		keptAtEnd = { ...next.keepAtEnd };
		keepChoices = { groups: { ...next.keep }, items: {} };
		abilities = { ...next.abilities };
	}

	async function savePreset(): Promise<void> {
		if (!isGM()) return;
		const name = await askPresetName();
		if (!name) return;
		if (actorTransformPresetStore.isShippedName(name)) {
			ui.notifications?.warn(localize(`${PRESETS}.shippedName`, { name }));
			return;
		}
		const used = actorTransformPresetStore.named(name);
		if (used) {
			const replace = await foundry.applications.api.DialogV2.confirm({
				window: { title: localize(`${PRESETS}.replaceTitle`) },
				content: `<p>${foundry.utils.escapeHTML(localize(`${PRESETS}.replace`, { name: used.name }))}</p>`,
				rejectClose: false,
			} as never);
			if (replace !== true) return;
		}
		await actorTransformPresetStore.save(name, $state.snapshot(settings) as ActorTransformSettings);
		saved = actorTransformPresetStore.list();
		chosen = actorTransformPresetStore.named(name)?.id ?? chosen;
	}

	async function deletePreset(id: string): Promise<void> {
		const preset = saved.find((each) => each.id === id);
		if (!preset || !isGM()) return;
		const confirmed = await foundry.applications.api.DialogV2.confirm({
			window: { title: localize(`${PRESETS}.deleteTitle`) },
			content: `<p>${foundry.utils.escapeHTML(localize(`${PRESETS}.deleteQuestion`, { name: preset.name }))}</p>`,
			rejectClose: false,
		} as never);
		if (confirmed !== true) return;
		await actorTransformPresetStore.remove(id);
		saved = actorTransformPresetStore.list();
	}

	/** The box of a group sets all its items, so their single ticks go. */
	function keepGroup(group: KeepGroup, kept: boolean) {
		const items = { ...keepChoices.items };
		for (const { id } of byGroup.get(group) ?? []) delete items[id];
		keepChoices = { groups: { ...keepChoices.groups, [group]: kept }, items };
	}

	async function drop(event: DragEvent): Promise<void> {
		const data = droppedData(event.dataTransfer, 'Actor');
		if (!data) return;
		event.preventDefault();
		event.stopPropagation();
		const found = (await fromUuid(data.uuid as never)) as TransformableActor | null;
		const refusal = actorTransformationRefusal(actor, found);
		if (refusal) {
			warnRefusal(refusal, actor);
			return;
		}
		creature = found;
	}

	return {
		get title() {
			return localize('NIMBLE.transformation.title', { name: own.name });
		},
		get actor() {
			return own;
		},
		get creature() {
			return shown;
		},
		get disabledReason() {
			if (!creature) return localize('NIMBLE.transformation.noCreature');
			return noMax ? localize(`${HP}.noMax`) : '';
		},
		/** The rows under Advanced: each part, and what it does now. None before there is a creature. */
		get advancedRows() {
			return advancedRows;
		},
		/** The row under Advanced that shows its settings. Only one is open at a time. */
		get openRow() {
			return openRow;
		},
		/** The Advanced parts. */
		get parts() {
			return lines;
		},
		/** The id of the preset that the settings agree with, or `custom`. */
		get preset() {
			return preset;
		},
		get presets() {
			return presetList;
		},
		/** The actor as the Form will have it, for the rail. */
		get result() {
			return result;
		},
		get canSavePreset() {
			return isGM();
		},
		choosePreset(id: string) {
			const next = presetChoice.settingsOf(id);
			if (!next) return;
			chosen = id;
			applySettings(next);
		},
		savePreset,
		deletePreset,
		chooseMaxHp(value: ActorTransformHpChoices['max']) {
			hp = { ...hp, max: value };
		},
		setFormula(formula: string) {
			hp = { ...hp, formula };
		},
		setEndAtZero(on: boolean) {
			hp = { ...hp, endAtZero: on };
		},
		setExtraDamage(on: boolean) {
			hp = { ...hp, extraDamage: on };
		},
		keepAtEnd(value: keyof ActorTransformKeepAtEnd, kept: boolean) {
			keptAtEnd = { ...keptAtEnd, [value]: kept };
		},
		keepGroup,
		tickAbility(kind: ActorTransformAbilityKind, on: boolean) {
			abilities = { ...abilities, [kind]: on };
		},
		/** A whole number of actions, 0 or more. */
		setActionCost(cost: number) {
			if (Number.isFinite(cost))
				abilities = { ...abilities, actionCost: Math.max(0, Math.floor(cost)) };
		},
		/** A single tick, stored only where it differs from its group. Ticks that agree set the group. */
		keepItem(group: KeepGroup, id: string, kept: boolean) {
			const items = { ...keepChoices.items, [id]: kept };
			const ids = (byGroup.get(group) ?? []).map((item) => item.id);
			if (ids.every((each) => (items[each] ?? keepChoices.groups[group]) === kept)) {
				keepGroup(group, kept);
				return;
			}
			if (kept === keepChoices.groups[group]) delete items[id];
			keepChoices = { ...keepChoices, items };
		},
		toggleGroup(group: KeepGroup) {
			openGroups = { ...openGroups, [group]: !openGroups[group] };
		},
		toggleRow(part: ActorTransformSettingsPart) {
			openRow = openRow === part ? null : part;
		},
		choose(part: keyof ActorTransformLook, value: string) {
			look = { ...look, [part]: value };
		},
		/** One box in a row: ticking one unticks the other, and with neither the creature's number is used. */
		tick(row: ActorTransformNumberRow, box: 'keep' | 'higher', ticked: boolean) {
			if (locked(row)) return;
			numbers = { ...numbers, [row]: ticked ? box : 'form' };
		},
		drop,
		clear() {
			creature = null;
		},
		cancel() {
			void getProps().dialog.close();
		},
		transform() {
			if (!creature || noMax) return;
			void getProps().dialog.submitActivation({
				creature,
				look: $state.snapshot(look),
				numbers: { ...choices },
				hp: { ...hpChoices },
				keepAtEnd: { ...keptAtEnd },
				keep: $state.snapshot(keepChoices),
				abilities: { ...abilities },
			});
		},
	};
}
