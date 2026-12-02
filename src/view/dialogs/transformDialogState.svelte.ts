import { tick } from 'svelte';
import type {
	TransformAbilities,
	TransformAtEnd,
	TransformDialogProps,
	TransformHpPart,
	TransformKeep,
	TransformKeepGroup,
	TransformLookLine,
	TransformNumberLine,
} from '#types/components/TransformDialog.d.ts';
import type { TransformableActor } from '#types/transformation.d.ts';
import { droppedData } from '#utils/documents/droppedData.js';
import localize from '#utils/localize.js';
import { actorNumbers } from '#utils/transformation/actorNumbers.js';
import { creatureStats } from '#utils/transformation/creatureStats.js';
import { formMaxHp } from '#utils/transformation/formMaxHp.js';
import { formIdOf } from '#utils/transformation/formPart.js';
import { keepGroupOf } from '#utils/transformation/keepGroupOf.js';
import { resolveFormNumbers } from '#utils/transformation/resolveFormNumbers.js';
import { transformationRefusal } from '#utils/transformation/transformationRefusal.js';
import type { UsableItem } from '#utils/transformation/unusableReason.js';
import { warnRefusal } from '#utils/transformation/warnRefusal.js';
import {
	DEFAULT_FORM_HP,
	DEFAULT_FORM_LOOK,
	FORM_ABILITY_KINDS,
	FORM_MAX_HP_SOURCES,
	FORM_NAMES,
	FORM_NUMBER_ROWS,
	FORM_PARTS,
	type FormAbilities,
	type FormAbilityKind,
	type FormHpChoices,
	type FormKeep,
	type FormKeepAtEnd,
	type FormLook,
	type FormNumberChoices,
	type FormNumberRow,
	HIGHER_NUMBER_ROWS,
	KEEP_ALL,
	KEEP_ALL_AT_END,
	KEEP_GROUPS,
	KEPT_AT_END,
	type KeepGroup,
	LOOK_ONLY_ABILITIES,
	LOOK_ONLY_NUMBERS,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import { formNumberTexts } from './formNumberTexts.js';

const LOOK = 'NIMBLE.transformation.look';
const NUMBERS = 'NIMBLE.transformation.numbers';
const HP = 'NIMBLE.transformation.hp';
const AT_END = 'NIMBLE.transformation.atEnd';
const KEEP = 'NIMBLE.transformation.keep';
const ABILITIES = 'NIMBLE.transformation.abilities';
/** The extra damage in the example of "Deal the extra damage". */
const EXAMPLE_EXTRA = 6;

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
	let creature = $state.raw<TransformableActor | null>(getProps().creature ?? null);
	let look = $state<FormLook>({ ...DEFAULT_FORM_LOOK });
	let numbers = $state<FormNumberChoices>({ ...LOOK_ONLY_NUMBERS });
	let hp = $state<FormHpChoices>({ ...DEFAULT_FORM_HP });
	let keptAtEnd = $state<FormKeepAtEnd>({ ...KEEP_ALL_AT_END });
	let keepChoices = $state<FormKeep>({ groups: { ...KEEP_ALL.groups }, items: {} });
	let abilities = $state<FormAbilities>({ ...LOOK_ONLY_ABILITIES });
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

	const numberLines = $derived.by((): TransformNumberLine[] => {
		const size = choices.size === 'form' && stored ? stored.system : actor.system;
		const results =
			stats &&
			formNumberTexts(
				resolveFormNumbers(actorNumbers(actor.system), stats, choices),
				size.attributes.sizeCategory,
				hpResult,
			);
		return FORM_NUMBER_ROWS.map((row) => ({
			row,
			label: localize(`${NUMBERS}.rows.${row}`),
			keep: choices[row] === 'keep',
			higher: HIGHER_NUMBER_ROWS.includes(row) ? choices[row] === 'higher' : undefined,
			locked: locked(row),
			result: results?.[row] ?? '',
		}));
	});

	const hpPart = $derived.by((): TransformHpPart | null => {
		if (!stats || choices.hp === 'keep') return null;
		const goesBack = {
			name: own.name,
			value: String(ownHp?.value ?? 0),
			max: String(ownHp?.max ?? 0),
		};
		const example = maxHp ?? stats.hp ?? 0;
		return {
			heading: localize(`${HP}.heading`, { creature: form }),
			max: {
				label: localize(`${HP}.max`),
				value: hp.max,
				options: FORM_MAX_HP_SOURCES.map((value) => ({
					value,
					label:
						value === 'custom'
							? localize(`${HP}.custom`)
							: localize(`${HP}.creatureMax`, { creature: form, hp: String(stats.hp ?? 0) }),
				})),
			},
			custom:
				hp.max === 'custom'
					? {
							label: localize(`${HP}.customMax`),
							formula: hp.formula,
							hint:
								maxHp === null
									? localize(`${HP}.formulaHelp`)
									: localize(`${HP}.formulaGives`, { hp: String(maxHp) }),
						}
					: null,
			endAtZero: {
				label: localize(`${HP}.endAtZero`),
				hint: localize(`${HP}.${hpChoices.extraDamage ? 'goesBackMinus' : 'goesBack'}`, goesBack),
				on: hp.endAtZero,
			},
			extraDamage: {
				label: localize(`${HP}.extraDamage`, { name: own.name }),
				hint: localize(`${HP}.extraExample`, {
					creature: form,
					hp: String(example),
					damage: String(example + EXAMPLE_EXTRA),
					extra: String(EXAMPLE_EXTRA),
					name: own.name,
				}),
				on: hpChoices.extraDamage,
				disabled: !hp.endAtZero,
			},
		};
	});

	const noMax = $derived(!!hpPart && maxHp === null);

	const atEnd = $derived.by((): TransformAtEnd => {
		const ownHpBack = choices.hp === 'form';
		const hero = actor.type === 'character';
		const shown = KEPT_AT_END.filter((value) =>
			value === 'hp' ? !ownHpBack : value === 'tempHp' || hero,
		);
		return {
			help: localize(`${AT_END}.${ownHpBack ? 'helpOwnHp' : 'help'}`),
			boxes: shown.map((value) => ({
				value,
				label: localize(`${AT_END}.values.${value}`),
				kept: keptAtEnd[value],
			})),
		};
	});

	const byGroup = $derived(itemsByGroup(actor.items));

	const keepPart = $derived.by(
		(): TransformKeep => ({
			help: localize(`${KEEP}.help`),
			groups: shownGroups(actor.type === 'character', byGroup).map((group): TransformKeepGroup => {
				const items = (byGroup.get(group) ?? []).map(({ id, name }) => ({
					id,
					name,
					kept: keepChoices.items[id] ?? keepChoices.groups[group],
				}));
				const kept = items.filter((item) => item.kept).length;
				return {
					group,
					label: localize(`${KEEP}.groups.${group}`),
					count: group === 'unarmedStrike' ? null : items.length,
					kept: items.length ? kept === items.length : keepChoices.groups[group],
					mixed: kept > 0 && kept < items.length,
					open: !!openGroups[group],
					items,
				};
			}),
		}),
	);

	/** A hero as the creature gives no abilities, so there is no part. */
	const abilitiesPart = $derived.by((): TransformAbilities | null => {
		if (stats && !stats.armor) return null;
		return {
			heading: localize(`${ABILITIES}.heading`, { creature: form }),
			boxes: FORM_ABILITY_KINDS.map((kind) => ({
				kind,
				label: localize(`${ABILITIES}.kinds.${kind}`),
				on: abilities[kind],
			})),
			actionCost:
				actor.type === 'character'
					? {
							label: localize(`${ABILITIES}.actionCost`),
							hint: localize(`${ABILITIES}.actionCostHint`),
							value: abilities.actionCost,
							disabled: !abilities.actions,
						}
					: null,
		};
	});

	const lookLines = $derived.by((): TransformLookLine[] => {
		const names = {
			own: own.name,
			form,
			both: localize(`${LOOK}.both`, { name: own.name, form }),
		};
		const whose = FORM_PARTS.map((value) => ({
			value,
			label: localize(`${LOOK}.of`, { name: names[value] }),
		}));
		return (Object.keys(DEFAULT_FORM_LOOK) as (keyof FormLook)[]).map((part) => ({
			part,
			label: localize(`${LOOK}.${part}`),
			value: look[part],
			options:
				part === 'name' ? FORM_NAMES.map((value) => ({ value, label: names[value] })) : whose,
		}));
	});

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
		get look() {
			return lookLines;
		},
		get numbers() {
			return numberLines;
		},
		get numbersHelp() {
			return localize(`${NUMBERS}.help`, { creature: form });
		},
		get resultHeading() {
			return localize(`${NUMBERS}.result`, { creature: form });
		},
		get hpPart() {
			return hpPart;
		},
		get atEnd() {
			return atEnd;
		},
		get keep() {
			return keepPart;
		},
		get abilities() {
			return abilitiesPart;
		},
		get heroCreatureNote() {
			return FORM_NUMBER_ROWS.some(locked)
				? localize(`${NUMBERS}.heroCreature`, { creature: form })
				: '';
		},
		/** Look only, or Custom when a box differs from it. Look only keeps every group and item. */
		get preset(): 'lookOnly' | 'custom' {
			const keepsAll =
				KEEP_GROUPS.every((group) => keepChoices.groups[group]) &&
				Object.keys(keepChoices.items).length === 0;
			const givesNone = FORM_ABILITY_KINDS.every(
				(kind) => abilities[kind] === LOOK_ONLY_ABILITIES[kind],
			);
			return keepsAll &&
				givesNone &&
				FORM_NUMBER_ROWS.every((row) => choices[row] === LOOK_ONLY_NUMBERS[row])
				? 'lookOnly'
				: 'custom';
		},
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
