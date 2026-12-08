import type {
	ActorTransformAtEnd,
	ActorTransformDialogAbilities,
	ActorTransformHpPart,
	ActorTransformKeepGroup,
	ActorTransformLookLine,
	ActorTransformSettingsLines,
} from '#types/components/ActorTransformDialog.d.ts';
import localize from '#utils/localize.js';
import {
	ACTOR_TRANSFORM_ABILITY_KINDS,
	ACTOR_TRANSFORM_MAX_HP_SOURCES,
	ACTOR_TRANSFORM_NAMES,
	ACTOR_TRANSFORM_NUMBER_ROWS,
	ACTOR_TRANSFORM_PARTS,
	type ActorTransformAbilities,
	type ActorTransformHpChoices,
	type ActorTransformKeepAtEnd,
	type ActorTransformLook,
	type ActorTransformName,
	type ActorTransformNumberChoices,
	type ActorTransformNumberRow,
	type ActorTransformPart,
	DEFAULT_ACTOR_TRANSFORM_LOOK,
	HIGHER_NUMBER_ROWS,
	KEPT_AT_END,
	type KeepGroup,
} from '../../../models/activeEffect/nimbleEffectChoices.js';

const TEXT = 'NIMBLE.transformation';
const TAB = `${TEXT}.formTab`;
/** The extra damage in the example of "Deal the extra damage". */
const EXAMPLE_EXTRA = 6;

/** The lang keys of the texts that differ between the Transform window and the Form tab. */
interface ActorTransformTextKeys {
	creatureMax: string;
	goesBack: string;
	goesBackMinus: string;
	extraHint: string;
	atEndHelpOwnHp: string;
	abilitiesHeading: string;
	/** Null: no help under the heading. */
	abilitiesHelp: string | null;
	numbersHelp: string;
	keepHelp: string;
}

/** The texts that name the actor and the creature, as the Transform window has them. */
const WINDOW_KEYS: ActorTransformTextKeys = {
	creatureMax: `${TEXT}.hp.creatureMax`,
	goesBack: `${TEXT}.hp.goesBack`,
	goesBackMinus: `${TEXT}.hp.goesBackMinus`,
	extraHint: `${TEXT}.hp.extraExample`,
	atEndHelpOwnHp: `${TEXT}.atEnd.helpOwnHp`,
	abilitiesHeading: `${TEXT}.abilities.heading`,
	abilitiesHelp: null,
	numbersHelp: `${TEXT}.numbers.help`,
	keepHelp: `${TEXT}.keep.help`,
};

/** The same texts in the Form tab, which say "the actor" and "the creature". */
const TAB_KEYS: ActorTransformTextKeys = {
	creatureMax: `${TAB}.hp.creatureMax`,
	goesBack: `${TAB}.hp.goesBack`,
	goesBackMinus: `${TAB}.hp.goesBackMinus`,
	extraHint: `${TAB}.hp.extraHint`,
	atEndHelpOwnHp: `${TAB}.atEndHelpOwnHp`,
	abilitiesHeading: `${TAB}.abilitiesHeading`,
	abilitiesHelp: `${TAB}.abilitiesHelp`,
	numbersHelp: `${TAB}.numbersHelp`,
	keepHelp: `${TAB}.keepHelp`,
};

const keysOf = (known: KnownActorTransformNumbers | null): ActorTransformTextKeys =>
	known ? WINDOW_KEYS : TAB_KEYS;

/** The numbers of a real actor and creature, as the Transform window has them. */
export interface KnownActorTransformNumbers {
	/** Null until there is a creature. */
	creatureHp: number | null;
	hasCreature: boolean;
	ownHp: { value: number; max: number } | null;
	/** The maximum HP of the Form, or null when it has none. */
	maxHp: number | null;
	results: Partial<Record<ActorTransformNumberRow, string>> | null;
	/** A hero as the creature gives no number for these rows. */
	locked(row: ActorTransformNumberRow): boolean;
}

export interface ActorTransformSettingsInput {
	look: ActorTransformLook;
	/** The numbers that apply, with each locked row as Keep. */
	numbers: ActorTransformNumberChoices;
	hp: ActorTransformHpChoices;
	keepAtEnd: ActorTransformKeepAtEnd;
	abilities: ActorTransformAbilities;
	/** The names in the texts. */
	names: { own: string; form: string };
	/** The labels of the Look choices. */
	lookLabels: {
		names: Record<ActorTransformName, string>;
		parts: Record<ActorTransformPart, string>;
	};
	/** A hero has Wounds, dice pools and an action cost. */
	hero: boolean;
	/** A hero as the creature gives no abilities. */
	creatureIsHero: boolean;
	keep: {
		groups: Record<KeepGroup, boolean>;
		shown: KeepGroup[];
		/** The single items of each group, or null for a form with no actor, which shows only the groups. */
		items: Map<KeepGroup, { id: string; name: string; kept: boolean }[]> | null;
		open: Partial<Record<KeepGroup, boolean>>;
	};
	/** The Transform window gives the numbers. The Form tab has no actor, so its texts say "the actor". */
	known: KnownActorTransformNumbers | null;
}

function hpPartOf(input: ActorTransformSettingsInput): ActorTransformHpPart | null {
	const { hp, names, known } = input;
	if (input.numbers.hp === 'keep' || (known && !known.hasCreature)) return null;
	const keys = keysOf(known);
	const creatureMax = localize(keys.creatureMax, {
		creature: names.form,
		hp: String(known?.creatureHp ?? 0),
	});
	const extraDamage = hp.endAtZero && hp.extraDamage;
	const goesBack = extraDamage ? keys.goesBackMinus : keys.goesBack;
	const example = known?.maxHp ?? known?.creatureHp ?? 0;
	return {
		heading: localize(`${TEXT}.hp.heading`, { creature: names.form }),
		max: {
			label: localize(`${TEXT}.hp.max`),
			value: hp.max,
			options: ACTOR_TRANSFORM_MAX_HP_SOURCES.map((value) => ({
				value,
				label: value === 'custom' ? localize(`${TEXT}.hp.custom`) : creatureMax,
			})),
		},
		custom:
			hp.max === 'custom'
				? {
						label: localize(`${TEXT}.hp.customMax`),
						formula: hp.formula,
						hint:
							known?.maxHp == null
								? localize(`${TEXT}.hp.formulaHelp`)
								: localize(`${TEXT}.hp.formulaGives`, { hp: String(known.maxHp) }),
					}
				: null,
		endAtZero: {
			label: localize(`${TEXT}.hp.endAtZero`),
			hint: localize(goesBack, {
				name: names.own,
				value: String(known?.ownHp?.value ?? 0),
				max: String(known?.ownHp?.max ?? 0),
			}),
			on: hp.endAtZero,
		},
		extraDamage: {
			label: localize(`${TEXT}.hp.extraDamage`, { name: names.own }),
			hint: localize(keys.extraHint, {
				creature: names.form,
				hp: String(example),
				damage: String(example + EXAMPLE_EXTRA),
				extra: String(EXAMPLE_EXTRA),
				name: names.own,
			}),
			on: extraDamage,
			disabled: !hp.endAtZero,
		},
	};
}

function atEndOf({
	numbers,
	hero,
	keepAtEnd,
	known,
}: ActorTransformSettingsInput): ActorTransformAtEnd {
	const ownHpBack = numbers.hp === 'form';
	const shown = KEPT_AT_END.filter((value) =>
		value === 'hp' ? !ownHpBack : value === 'tempHp' || hero,
	);
	const help = ownHpBack ? keysOf(known).atEndHelpOwnHp : `${TEXT}.atEnd.help`;
	return {
		help: localize(help),
		boxes: shown.map((value) => ({
			value,
			label: localize(`${TEXT}.atEnd.values.${value}`),
			kept: keepAtEnd[value],
		})),
	};
}

function keepGroupOf(
	{ keep }: ActorTransformSettingsInput,
	group: KeepGroup,
): ActorTransformKeepGroup {
	const label = localize(`${TEXT}.keep.groups.${group}`);
	if (!keep.items) {
		return {
			group,
			label,
			count: null,
			kept: keep.groups[group],
			mixed: false,
			open: false,
			items: [],
		};
	}
	const items = keep.items.get(group) ?? [];
	const kept = items.filter((item) => item.kept).length;
	return {
		group,
		label,
		count: group === 'unarmedStrike' ? null : items.length,
		kept: items.length ? kept === items.length : keep.groups[group],
		mixed: kept > 0 && kept < items.length,
		open: !!keep.open[group],
		items,
	};
}

function abilitiesOf(input: ActorTransformSettingsInput): ActorTransformDialogAbilities | null {
	const { abilities, known, names } = input;
	if (input.creatureIsHero) return null;
	const keys = keysOf(known);
	return {
		heading: localize(keys.abilitiesHeading, { creature: names.form }),
		...(keys.abilitiesHelp ? { help: localize(keys.abilitiesHelp) } : {}),
		boxes: ACTOR_TRANSFORM_ABILITY_KINDS.map((kind) => ({
			kind,
			label: localize(`${TEXT}.abilities.kinds.${kind}`),
			on: abilities[kind],
		})),
		actionCost: input.hero
			? {
					label: localize(`${TEXT}.abilities.actionCost`),
					hint: localize(`${TEXT}.abilities.actionCostHint`),
					value: abilities.actionCost,
					disabled: !abilities.actions,
				}
			: null,
	};
}

/**
 * The lines of the settings of a Form, as the Transform window and the Form tab of an effect show
 * them: Numbers, the HP of the Form, the groups to keep, the creature's abilities, Look, and what
 * stays at the end.
 */
export function actorTransformSettingsLines(
	input: ActorTransformSettingsInput,
): ActorTransformSettingsLines {
	const { known, names, numbers } = input;
	const keys = keysOf(known);
	const locked = (row: ActorTransformNumberRow) => known?.locked(row) ?? false;
	const whose = ACTOR_TRANSFORM_PARTS.map((value) => ({
		value,
		label: input.lookLabels.parts[value],
	}));
	const look: ActorTransformLookLine[] = (
		Object.keys(DEFAULT_ACTOR_TRANSFORM_LOOK) as (keyof ActorTransformLook)[]
	).map((part) => ({
		part,
		label: localize(`${TEXT}.look.${part}`),
		value: input.look[part],
		options:
			part === 'name'
				? ACTOR_TRANSFORM_NAMES.map((value) => ({ value, label: input.lookLabels.names[value] }))
				: whose,
	}));
	return {
		look,
		numbers: ACTOR_TRANSFORM_NUMBER_ROWS.map((row) => ({
			row,
			label: localize(`${TEXT}.numbers.rows.${row}`),
			keep: numbers[row] === 'keep',
			higher: HIGHER_NUMBER_ROWS.includes(row) ? numbers[row] === 'higher' : undefined,
			locked: locked(row),
			result: known?.results?.[row] ?? '',
		})),
		numbersHelp: localize(keys.numbersHelp, { creature: names.form }),
		resultHeading: localize(`${TEXT}.numbers.result`, { creature: names.form }),
		heroCreatureNote: ACTOR_TRANSFORM_NUMBER_ROWS.some(locked)
			? localize(`${TEXT}.numbers.heroCreature`, { creature: names.form })
			: '',
		hpPart: hpPartOf(input),
		atEnd: atEndOf(input),
		keep: {
			help: localize(keys.keepHelp),
			groups: input.keep.shown.map((group) => keepGroupOf(input, group)),
		},
		abilities: abilitiesOf(input),
	};
}
