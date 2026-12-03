import { tick } from 'svelte';
import type {
	TransformDialogProps,
	TransformSummary,
} from '#types/components/TransformDialog.d.ts';
import type { TransformableActor } from '#types/transformation.d.ts';
import { droppedData } from '#utils/documents/droppedData.js';
import localize from '#utils/localize.js';
import { actorNumbers } from '#utils/transformation/actorNumbers.js';
import { creatureStats } from '#utils/transformation/creatureStats.js';
import { formAbilityKindOf } from '#utils/transformation/formAbilityKind.js';
import { formMaxHp } from '#utils/transformation/formMaxHp.js';
import { formIdOf } from '#utils/transformation/formPart.js';
import { formPresetStore, type SavedFormPreset } from '#utils/transformation/formPresetStore.js';
import { keepGroupOf } from '#utils/transformation/keepGroupOf.js';
import { resolveFormNumbers } from '#utils/transformation/resolveFormNumbers.js';
import { transformationRefusal } from '#utils/transformation/transformationRefusal.js';
import type { UsableItem } from '#utils/transformation/unusableReason.js';
import { warnRefusal } from '#utils/transformation/warnRefusal.js';
import { formPresetChoice } from '#view/components/transformation/formPresetChoice.js';
import { formSettingsLines } from '#view/components/transformation/formSettingsLines.js';
import {
	FIRST_FORM_PRESET,
	FORM_NUMBER_ROWS,
	type FormAbilities,
	type FormAbilityKind,
	type FormHpChoices,
	type FormKeep,
	type FormKeepAtEnd,
	type FormLook,
	type FormNumberChoices,
	type FormNumberRow,
	type FormSettings,
	KEEP_GROUPS,
	type KeepGroup,
	SHIPPED_FORM_PRESETS,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import { askPresetName } from './askPresetName.js';
import { formNumberTexts } from './formNumberTexts.js';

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
		if (!group || formIdOf(item)) continue;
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

/** "Level 5, Medium" */
function infoOf({ levels, system }: TransformableActor, size: string): string {
	return localize('NIMBLE.transformation.info', {
		level: String(levels?.character ?? system.details?.level ?? ''),
		size: localize(`NIMBLE.sizeCategories.${size}`),
	});
}

export function createTransformDialogState(getProps: () => TransformDialogProps) {
	const first = SHIPPED_FORM_PRESETS[FIRST_FORM_PRESET];
	let creature = $state.raw<TransformableActor | null>(getProps().creature ?? null);
	let look = $state<FormLook>({ ...first.look });
	let numbers = $state<FormNumberChoices>({ ...first.numbers });
	let hp = $state<FormHpChoices>({ ...first.hp });
	let keptAtEnd = $state<FormKeepAtEnd>({ ...first.keepAtEnd });
	let keepChoices = $state<FormKeep>({ groups: { ...first.keep }, items: {} });
	let abilities = $state<FormAbilities>({ ...first.abilities });
	let saved = $state.raw<SavedFormPreset[]>(formPresetStore.list());
	/** The preset that the player chose last. It stays chosen while the settings agree with it. */
	let chosen = $state<string>(FIRST_FORM_PRESET);
	let openGroups = $state<Partial<Record<KeepGroup, boolean>>>({});
	let advanced = $state(false);

	const actor = $derived(getProps().actor);
	const own = $derived({
		name: actor.name,
		img: actor.img,
		info: infoOf(actor, actor.system.attributes.sizeCategory),
	});

	/** The stored data, as in the Form: a transformed creature shows its Form's look and size. */
	const stored = $derived(creature?.toObject() ?? null);
	const shown = $derived(
		creature && stored
			? {
					name: stored.name,
					img: stored.img ?? undefined,
					info: infoOf(creature, stored.system.attributes.sizeCategory),
				}
			: null,
	);
	const form = $derived(shown?.name ?? localize('NIMBLE.transformation.creature'));

	const stats = $derived(stored ? creatureStats(stored.system) : null);
	/** A row stays Keep when the creature gives no number for it, as a hero gives no armor or saves. */
	const locked = (row: FormNumberRow) => {
		const given: Partial<Record<FormNumberRow, unknown>> | null = stats;
		return given?.[row] === null;
	};
	const choices = $derived(
		Object.fromEntries(
			FORM_NUMBER_ROWS.map((row) => [row, locked(row) ? 'keep' : numbers[row]]),
		) as FormNumberChoices,
	);

	/** The actor's own HP, and the maximum HP of the Form when it does not keep them. */
	const ownHp = $derived(actor.system.attributes.hp ?? null);
	const maxHp = $derived(stats && choices.hp === 'form' ? formMaxHp(actor, stats.hp, hp) : null);
	/** The extra damage goes on only when the Form ends at 0 HP. */
	const hpChoices = $derived({ ...hp, extraDamage: hp.endAtZero && hp.extraDamage });
	const hpResult = $derived(
		choices.hp === 'keep' ? ownHp : maxHp === null ? null : { value: maxHp, max: maxHp },
	);

	const results = $derived.by(() => {
		if (!stats) return null;
		const size = choices.size === 'form' && stored ? stored.system : actor.system;
		return formNumberTexts(
			resolveFormNumbers(actorNumbers(actor.system), stats, choices),
			size.attributes.sizeCategory,
			hpResult,
		);
	});

	const byGroup = $derived(itemsByGroup(actor.items));

	/** A hero has no monster armor, and as the creature it gives no abilities. */
	const creatureIsHero = $derived(!!stats && !stats.armor);

	const lines = $derived.by(() => {
		const names = { own: own.name, form };
		const hero = actor.type === 'character';
		return formSettingsLines({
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

	const settings = $derived<FormSettings>({
		look,
		numbers,
		hp,
		keepAtEnd: keptAtEnd,
		keep: keepChoices.groups,
		abilities,
	});

	const presetChoice = $derived(
		formPresetChoice({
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

	const summary = $derived.by((): TransformSummary | null => {
		if (!stored || !stats) return null;
		const result = Object.fromEntries(lines.numbers.map(({ row, result }) => [row, result]));
		// An attack sequence is a heading over its actions, so the summary names only the actions.
		const given = creatureIsHero
			? []
			: (stored.items as { type: string; name: string; system?: { subtype?: string } }[]).filter(
					(item) => {
						const kind = formAbilityKindOf(item);
						return !!kind && abilities[kind] && item.system?.subtype !== 'attackSequence';
					},
				);
		const none = localize(`${NUMBERS}.none`);
		return {
			heading: localize(`${SUMMARY}.heading`, { name: own.name, creature: form }),
			lines: [
				{ label: localize(`${SUMMARY}.hp`), value: result.hp ?? '' },
				{ label: localize(`${SUMMARY}.armor`), value: result.armor ?? '' },
				{ label: localize(`${SUMMARY}.speeds`), value: result.speeds ?? '' },
				{ label: localize(`${SUMMARY}.size`), value: result.size ?? '' },
				{
					label: localize(`${SUMMARY}.abilities`),
					value: given.map(({ name }) => name.replace(/\.$/, '')).join(', ') || none,
				},
				{ label: localize(`${SUMMARY}.unusable`), value: itemCount(unusableCount) },
			],
		};
	});

	function applySettings(next: FormSettings) {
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
		if (formPresetStore.isShippedName(name)) {
			ui.notifications?.warn(localize(`${PRESETS}.shippedName`, { name }));
			return;
		}
		const used = formPresetStore.named(name);
		if (used) {
			const replace = await foundry.applications.api.DialogV2.confirm({
				window: { title: localize(`${PRESETS}.replaceTitle`) },
				content: `<p>${foundry.utils.escapeHTML(localize(`${PRESETS}.replace`, { name: used.name }))}</p>`,
				rejectClose: false,
			} as never);
			if (replace !== true) return;
		}
		await formPresetStore.save(name, $state.snapshot(settings) as FormSettings);
		saved = formPresetStore.list();
		chosen = formPresetStore.named(name)?.id ?? chosen;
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
		await formPresetStore.remove(id);
		saved = formPresetStore.list();
	}

	/** Core keeps a window on the screen only when it is placed, not when its content grows. */
	function keepOnScreen(): void {
		void tick().then(() => getProps().dialog.setPosition?.({}));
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
		const refusal = transformationRefusal(actor, found);
		if (refusal) {
			warnRefusal(refusal, actor);
			return;
		}
		creature = found;
		keepOnScreen();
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
		get advanced() {
			return advanced;
		},
		/** The Advanced parts. */
		get parts() {
			return lines;
		},
		get look() {
			return lines.look;
		},
		get numbers() {
			return lines.numbers;
		},
		get numbersHelp() {
			return lines.numbersHelp;
		},
		get resultHeading() {
			return lines.resultHeading;
		},
		get hpPart() {
			return lines.hpPart;
		},
		get atEnd() {
			return lines.atEnd;
		},
		get keep() {
			return lines.keep;
		},
		get abilities() {
			return lines.abilities;
		},
		get heroCreatureNote() {
			return lines.heroCreatureNote;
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
		get summary() {
			return summary;
		},
		get canSavePreset() {
			return isGM();
		},
		choosePreset(id: string) {
			const next = presetChoice.settingsOf(id);
			if (!next) return;
			chosen = id;
			applySettings(next);
			keepOnScreen();
		},
		savePreset,
		deletePreset,
		chooseMaxHp(value: FormHpChoices['max']) {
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
		keepAtEnd(value: keyof FormKeepAtEnd, kept: boolean) {
			keptAtEnd = { ...keptAtEnd, [value]: kept };
		},
		keepGroup,
		tickAbility(kind: FormAbilityKind, on: boolean) {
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
		toggleAdvanced() {
			advanced = !advanced;
			keepOnScreen();
		},
		choose(part: keyof FormLook, value: string) {
			look = { ...look, [part]: value };
		},
		/** One box in a row: ticking one unticks the other, and with neither the creature's number is used. */
		tick(row: FormNumberRow, box: 'keep' | 'higher', ticked: boolean) {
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
