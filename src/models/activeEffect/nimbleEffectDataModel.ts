import { isEffectWithoutItsActorTransform } from '../../utils/actorTransformation/currentActorTransform.js';
import { isReplacedActorTransform } from '../../utils/actorTransformation/isReplacedActorTransform.js';
import type { UnusableReason } from '../../utils/actorTransformation/unusableReason.js';
import { rules } from '../item/common.js';
import {
	ACTOR_TRANSFORM_ABILITY_KINDS,
	ACTOR_TRANSFORM_CREATURE_CHOICES,
	ACTOR_TRANSFORM_FEATURE_SOURCES,
	ACTOR_TRANSFORM_MAX_HP_SOURCES,
	ACTOR_TRANSFORM_NAMES,
	ACTOR_TRANSFORM_NUMBER_CHOICES,
	ACTOR_TRANSFORM_PARTS,
	CLOCKS,
	DEFAULT_ACTOR_TRANSFORM_ABILITIES,
	DEFAULT_ACTOR_TRANSFORM_HP,
	DEFAULT_ACTOR_TRANSFORM_LOOK,
	DEFAULT_NO_CREATURE_LOOK,
	ESCAPE_SAVES,
	ESCAPE_SKILLS,
	EVENT_SUBJECTS,
	KEEP_ALL,
	KEEP_ALL_AT_END,
	KEEP_GROUPS,
	KEPT_AT_END,
	LASTS_UNTIL_EVENTS,
	LASTS_UNTIL_KINDS,
	LOOK_ONLY_NUMBERS,
	MONSTER_ARMOR_TYPES,
	noFeaturesToChoose,
	SAVE_KEYS,
	SPEED_TYPES,
	TIME_UNITS,
	TURN_BOUNDARIES,
	TURN_SPANS,
} from './nimbleEffectChoices.js';

const { fields } = foundry.data;

/**
 * AE V2 (Foundry V14) moved the document-level `changes` array into the type
 * data model: every ActiveEffect TypeDataModel must define a core-compatible
 * `changes` field or Game##verifyActiveEffectModels errors at world load and
 * force-extends the schema. This mirrors foundry.data.ActiveEffectTypeDataModel's
 * schema (that base class is not yet typed by fvtt-types); the verifier
 * requires an ArrayField of SchemaFields with string `type`/`phase` and
 * numeric `priority`.
 */
function validateChangeType(type: string): true {
	if (type.length < 3) throw new Error('must be at least three characters long');
	if (
		!/^custom\.-?\d+$/.test(type) &&
		!type.split('.').every((part) => /^[a-z0-9]+$/i.test(part))
	) {
		throw new Error(
			'A change type must either be a sequence of dot-delimited, alpha-numeric substrings or of the form "custom.{number}"',
		);
	}
	return true;
}

const changesSchema = () => ({
	changes: new fields.ArrayField(
		new fields.SchemaField({
			key: new fields.StringField({ required: true }),
			type: new fields.StringField({
				required: true,
				blank: false,
				initial: 'add',
				validate: validateChangeType,
			}),
			// fvtt-types does not declare `serializable`; core's form input needs it.
			value: new fields.AnyField({
				required: true,
				nullable: true,
				initial: '',
				...({ serializable: true } as object),
			}),
			phase: new fields.StringField({ required: true, blank: false, initial: 'initial' }),
			priority: new fields.NumberField(),
		}),
	),
});

const nullableChoice = (choices: readonly string[]) =>
	new fields.StringField({ required: true, nullable: true, initial: null, choices: [...choices] });

const choice = <Choice extends string>(choices: readonly Choice[], initial: Choice) =>
	new fields.StringField({
		required: true,
		nullable: false,
		blank: false,
		initial,
		choices: [...choices],
	});

/** One moment that ends the effect. Fields that belong to another kind stay null or blank. */
const momentSchema = () =>
	new fields.SchemaField({
		kind: choice(LASTS_UNTIL_KINDS, 'turn'),
		boundary: nullableChoice(TURN_BOUNDARIES),
		clock: nullableChoice(CLOCKS),
		span: nullableChoice(TURN_SPANS),
		value: new fields.NumberField({
			required: true,
			nullable: true,
			initial: null,
			integer: true,
			min: 1,
		}),
		units: nullableChoice(TIME_UNITS),
		who: nullableChoice(EVENT_SUBJECTS),
		event: nullableChoice(LASTS_UNTIL_EVENTS),
		effectName: new fields.StringField({ required: true, nullable: false, initial: '' }),
		damageTypes: new fields.ArrayField(
			new fields.StringField({ required: true, nullable: false, blank: false }),
			{ required: true, nullable: false, initial: () => [] },
		),
		/** The condition rows of "only if a condition is true". Empty: in every case. */
		predicate: new fields.ObjectField({ required: true, nullable: false, initial: () => ({}) }),
	});

const KEEP_OR_ACTOR_TRANSFORM = ['keep', 'form'] as const;

const numberSchema = (initial: number) =>
	new fields.NumberField({ required: true, nullable: false, integer: true, initial });

const damageTypesSchema = () =>
	new fields.ArrayField(new fields.StringField({ required: true, nullable: false, blank: false }), {
		required: true,
		nullable: false,
		initial: () => [],
	});

/** Keep, Use higher or neither for each number. Without them, a Form keeps the numbers of Look only. */
const actorTransformNumbersSchema = () =>
	new fields.SchemaField({
		hp: choice(KEEP_OR_ACTOR_TRANSFORM, LOOK_ONLY_NUMBERS.hp as 'keep'),
		armor: choice(KEEP_OR_ACTOR_TRANSFORM, LOOK_ONLY_NUMBERS.armor as 'keep'),
		saves: choice(ACTOR_TRANSFORM_NUMBER_CHOICES, LOOK_ONLY_NUMBERS.saves),
		speeds: choice(ACTOR_TRANSFORM_NUMBER_CHOICES, LOOK_ONLY_NUMBERS.speeds),
		size: choice(KEEP_OR_ACTOR_TRANSFORM, LOOK_ONLY_NUMBERS.size as 'form'),
		defenses: choice(KEEP_OR_ACTOR_TRANSFORM, LOOK_ONLY_NUMBERS.defenses as 'keep'),
	});

const identifiersSchema = () =>
	new fields.ArrayField(new fields.StringField({ required: true, nullable: false, blank: false }), {
		required: true,
		nullable: false,
		initial: () => [],
	});

const nullableGroup = (group: Record<string, foundry.data.fields.DataField.Any>) =>
	new fields.SchemaField(group, { required: true, nullable: true, initial: null });

/**
 * The creature's numbers when the Form began. A hero as the creature gives no armor, saves or
 * resistances, so those are null.
 */
const creatureStatsSchema = () =>
	nullableGroup({
		hp: new fields.NumberField({ required: true, nullable: true, integer: true, initial: null }),
		armor: new fields.StringField({
			required: true,
			nullable: true,
			initial: null,
			choices: [...MONSTER_ARMOR_TYPES],
		}),
		saves: nullableGroup(
			Object.fromEntries(
				SAVE_KEYS.map((save) => [
					save,
					new fields.SchemaField({ mod: numberSchema(0), rollMode: numberSchema(0) }),
				]),
			),
		),
		speeds: new fields.SchemaField(
			Object.fromEntries(SPEED_TYPES.map((type) => [type, numberSchema(0)])),
		),
		defenses: nullableGroup({
			resistances: damageTypesSchema(),
			immunities: damageTypesSchema(),
			vulnerabilities: damageTypesSchema(),
		}),
	});

const actorTransformLookSchema = () =>
	new fields.SchemaField({
		name: choice(ACTOR_TRANSFORM_NAMES, DEFAULT_ACTOR_TRANSFORM_LOOK.name),
		art: choice(ACTOR_TRANSFORM_PARTS, DEFAULT_ACTOR_TRANSFORM_LOOK.art),
		vision: choice(ACTOR_TRANSFORM_PARTS, DEFAULT_ACTOR_TRANSFORM_LOOK.vision),
		light: choice(ACTOR_TRANSFORM_PARTS, DEFAULT_ACTOR_TRANSFORM_LOOK.light),
	});

const actorTransformHpSchema = () =>
	new fields.SchemaField({
		max: choice(ACTOR_TRANSFORM_MAX_HP_SOURCES, DEFAULT_ACTOR_TRANSFORM_HP.max),
		formula: new fields.StringField({ required: true, nullable: false, initial: '' }),
		endAtZero: new fields.BooleanField({ initial: DEFAULT_ACTOR_TRANSFORM_HP.endAtZero }),
		extraDamage: new fields.BooleanField({ initial: DEFAULT_ACTOR_TRANSFORM_HP.extraDamage }),
	});

const keepAtEndSchema = () =>
	new fields.SchemaField(
		Object.fromEntries(
			KEPT_AT_END.map((value) => [
				value,
				new fields.BooleanField({ initial: KEEP_ALL_AT_END[value] }),
			]),
		),
	);

const keepGroupsSchema = () =>
	new fields.SchemaField(
		Object.fromEntries(
			KEEP_GROUPS.map((group) => [
				group,
				new fields.BooleanField({ initial: KEEP_ALL.groups[group] }),
			]),
		),
	);

const actorTransformAbilitiesSchema = () =>
	new fields.SchemaField({
		...Object.fromEntries(
			ACTOR_TRANSFORM_ABILITY_KINDS.map((kind) => [
				kind,
				new fields.BooleanField({ initial: DEFAULT_ACTOR_TRANSFORM_ABILITIES[kind] }),
			]),
		),
		actionCost: new fields.NumberField({
			required: true,
			nullable: false,
			integer: true,
			min: 0,
			initial: DEFAULT_ACTOR_TRANSFORM_ABILITIES.actionCost,
		}),
	});

const endableSchema = () =>
	new fields.BooleanField({ required: true, nullable: false, initial: true });

const keepTempHpOnChangeSchema = () =>
	new fields.BooleanField({ required: true, nullable: false, initial: false });

const requiredText = (initial = '') =>
	new fields.StringField({ required: true, nullable: false, initial });

/** An item that Always keep or Never keep names. It matches the actor's items by identifier. */
const keptItemSchema = () =>
	new fields.SchemaField({
		identifier: new fields.StringField({ required: true, nullable: false, blank: false }),
		name: requiredText(),
		img: new fields.StringField({ required: true, nullable: true, initial: null }),
		uuid: requiredText(),
	});

/**
 * The settings of a transformation effect on an item. The effect that goes on the creature is a
 * Form made from them. Null: the effect is not a transformation.
 */
const refFields = () => ({
	uuid: requiredText(),
	name: requiredText(),
	img: new fields.StringField({ required: true, nullable: true, initial: null }),
});

const actorTransformationSchema = () =>
	new fields.SchemaField(
		{
			creatureChoice: choice(ACTOR_TRANSFORM_CREATURE_CHOICES, 'one'),
			creature: new fields.SchemaField(refFields(), {
				required: true,
				nullable: true,
				initial: null,
			}),
			creatures: new fields.ArrayField(new fields.SchemaField(refFields()), {
				required: true,
				initial: () => [],
			}),
			none: new fields.SchemaField({
				img: new fields.StringField({
					required: true,
					nullable: true,
					initial: DEFAULT_NO_CREATURE_LOOK.img,
				}),
				size: requiredText(DEFAULT_NO_CREATURE_LOOK.size),
			}),
			look: actorTransformLookSchema(),
			numbers: actorTransformNumbersSchema(),
			hp: actorTransformHpSchema(),
			keepAtEnd: keepAtEndSchema(),
			keep: keepGroupsSchema(),
			always: new fields.ArrayField(keptItemSchema(), { required: true, initial: () => [] }),
			never: new fields.ArrayField(keptItemSchema(), { required: true, initial: () => [] }),
			abilities: actorTransformAbilitiesSchema(),
			/** Item data that the Form adds. */
			moreAbilities: new fields.ArrayField(new fields.ObjectField(), {
				required: true,
				initial: () => [],
			}),
			endable: endableSchema(),
			keepTempHpOnChange: keepTempHpOnChangeSchema(),
			features: new fields.SchemaField({
				from: choice(ACTOR_TRANSFORM_FEATURE_SOURCES, noFeaturesToChoose().from),
				group: requiredText(),
				items: new fields.ArrayField(new fields.SchemaField(refFields()), {
					required: true,
					initial: () => [],
				}),
				count: new fields.NumberField({
					required: true,
					nullable: false,
					integer: true,
					min: 0,
					initial: noFeaturesToChoose().count,
				}),
			}),
		},
		{ required: true, nullable: true, initial: null },
	);

/**
 * The Form that this effect is. The look and the size category copied from the creature are in the
 * changes. Core does not apply a token size from a change, so that size is here.
 */
const actorTransformSchema = () =>
	new fields.SchemaField(
		{
			creature: new fields.SchemaField({
				uuid: new fields.StringField({ required: true, nullable: false, initial: '' }),
				name: new fields.StringField({ required: true, nullable: false, initial: '' }),
			}),
			look: actorTransformLookSchema(),
			tokenSize: new fields.SchemaField({
				width: new fields.NumberField({ required: true, nullable: false, initial: 1 }),
				height: new fields.NumberField({ required: true, nullable: false, initial: 1 }),
				depth: new fields.NumberField({ required: true, nullable: false, initial: 1 }),
			}),
			numbers: actorTransformNumbersSchema(),
			stats: creatureStatsSchema(),
			hp: actorTransformHpSchema(),
			/** The maximum HP of the Form when it began, or null when the actor keeps its HP. */
			maxHp: new fields.NumberField({
				required: true,
				nullable: true,
				integer: true,
				initial: null,
			}),
			keepAtEnd: keepAtEndSchema(),
			keep: new fields.SchemaField({
				groups: keepGroupsSchema(),
				items: new fields.TypedObjectField(new fields.BooleanField()),
				always: identifiersSchema(),
				never: identifiersSchema(),
			}),
			abilities: actorTransformAbilitiesSchema(),
			/** False when the author left out End transformation. */
			endable: endableSchema(),
			keepTempHpOnChange: keepTempHpOnChangeSchema(),
			/** The identifier of the item that gave the Form, for the form conditions. Empty: a manual Form. */
			identifier: requiredText(),
		},
		{ required: true, nullable: true, initial: null },
	);

const effectSchema = () => ({
	lastsUntil: new fields.ArrayField(momentSchema(), {
		required: true,
		nullable: false,
		initial: () => [],
	}),
	escape: new fields.SchemaField({
		dc: new fields.StringField({ required: true, nullable: false, blank: true, initial: '' }),
		saves: new fields.ArrayField(
			new fields.StringField({ required: true, nullable: false, choices: [...ESCAPE_SAVES] }),
			{ required: true, nullable: false, initial: () => ['strength', 'dexterity'] },
		),
		noDc: new fields.BooleanField({ required: true, nullable: false, initial: false }),
		skills: new fields.ArrayField(
			new fields.StringField({ required: true, nullable: false, choices: [...ESCAPE_SKILLS] }),
			{ required: true, nullable: false, initial: () => [] },
		),
	}),
	tempHp: new fields.NumberField({
		required: true,
		nullable: true,
		initial: null,
		integer: true,
		min: 0,
	}),
	minor: new fields.BooleanField({ required: true, nullable: false, initial: false }),
	stacks: new fields.SchemaField({
		/** A new application of the same effect adds 1 to `count`. */
		on: new fields.BooleanField({ required: true, nullable: false, initial: false }),
		count: new fields.NumberField({
			required: true,
			nullable: false,
			integer: true,
			min: 1,
			initial: 1,
		}),
		/** At this count the holder gains `effectId`. Null: nothing happens at a count. */
		at: new fields.NumberField({
			required: true,
			nullable: true,
			integer: true,
			min: 2,
			initial: null,
		}),
		/** An effect of the item that applies this one. */
		effectId: new fields.StringField({ required: true, nullable: false, blank: true, initial: '' }),
	}),
	/** With no moments: the status's own Lasts Until does not apply, so only removing it ends it. */
	untilRemoved: new fields.BooleanField({ required: true, nullable: false, initial: false }),
	/** The rule formulas of a copy read the holder each time, not the applier at apply time. */
	readsHolder: new fields.BooleanField({ required: true, nullable: false, initial: false }),
	form: actorTransformSchema(),
	transformation: actorTransformationSchema(),
});

declare namespace NimbleEffectData {
	type Schema = DataSchema &
		ReturnType<typeof changesSchema> &
		ReturnType<typeof rules> &
		ReturnType<typeof effectSchema>;
	interface BaseData extends Record<string, unknown> {}
	interface DerivedData extends Record<string, unknown> {}
}

class NimbleEffectData extends foundry.abstract.TypeDataModel<
	NimbleEffectData.Schema,
	ActiveEffect.Implementation,
	NimbleEffectData.BaseData,
	NimbleEffectData.DerivedData
> {
	static override defineSchema(): NimbleEffectData.Schema {
		return {
			...changesSchema(),
			...rules(),
			...effectSchema(),
		};
	}

	/** Undefined leaves it to core, which suppresses an expired effect. */
	get isSuppressed(): true | undefined {
		const effect = this.parent as unknown as Parameters<typeof isReplacedActorTransform>[0] &
			Parameters<typeof isEffectWithoutItsActorTransform>[0] & {
				transfer?: boolean;
				parent: { unusable?: UnusableReason | null } | null;
			};
		if (this.form) return isReplacedActorTransform(effect) || undefined;
		// An always-on effect follows its item. Effects that were applied to the actor stay on.
		const ofUnusableItem = !!effect.transfer && !!effect.parent?.unusable;
		return isEffectWithoutItsActorTransform(effect) || ofUnusableItem || undefined;
	}
}

export { NimbleEffectData };
