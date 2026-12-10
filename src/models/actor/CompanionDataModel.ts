import parseMonsterLevel from '#utils/parseMonsterLevel.js';
import { attackSequence, currency, savingThrows } from './common.js';

const { fields } = foundry.data;

/** How the companion joined the party, which is what decides its level and action count. */
export const COMPANION_KINDS = ['adventuringCompanion', 'sidekick', 'pet'] as const;
export type CompanionKind = (typeof COMPANION_KINDS)[number];

/**
 * A companion's maximum hit points. The published companions print hit points per level and never
 * as a total, so Grace at 6/LVL and level 3 has 18. No per-level value means the maximum was typed
 * in directly, which is how a pet with flat hit points works, and it is left alone.
 */
export function companionMaxHp(hpPerLevel: number, level: unknown, typedMax: number): number {
	if (hpPerLevel <= 0) return typedMax;
	return hpPerLevel * (parseMonsterLevel(level) ?? 1);
}

/** ******************************** */
//            Companion Schema
/** ******************************** */
const CompanionSchema = () => ({
	attributes: new fields.SchemaField({
		armor: new fields.StringField({ required: true, nullable: false, initial: 'none' }),
		damageResistances: new fields.ArrayField(
			new fields.StringField({ required: true, nullable: false }),
			{ required: true, nullable: false, initial: [] },
		),
		damageVulnerabilities: new fields.ArrayField(
			new fields.StringField({ required: true, nullable: false }),
			{ required: true, nullable: false, initial: [] },
		),
		damageImmunities: new fields.ArrayField(
			new fields.StringField({ required: true, nullable: false }),
			{ required: true, nullable: false, initial: [] },
		),
		hp: new fields.SchemaField({
			max: new fields.NumberField({ required: true, initial: 0, nullable: false }),
			temp: new fields.NumberField({ required: true, initial: 0, nullable: false }),
			value: new fields.NumberField({ required: true, initial: 0, nullable: false }),
		}),
		/**
		 * Hit points per level. Published companions print their HP this way and only this way:
		 * Stabs is 5/LVL and Grace is 6/LVL, so max HP is derived rather than typed in.
		 */
		hpPerLevel: new fields.NumberField({
			required: true,
			nullable: false,
			initial: 0,
			integer: true,
			min: 0,
		}),
		movement: new fields.SchemaField({
			burrow: new fields.NumberField({
				required: true,
				nullable: false,
				initial: 0,
				integer: true,
				min: 0,
			}),
			climb: new fields.NumberField({
				required: true,
				nullable: false,
				initial: 0,
				integer: true,
				min: 0,
			}),
			fly: new fields.NumberField({
				required: true,
				nullable: false,
				initial: 0,
				integer: true,
				min: 0,
			}),
			swim: new fields.NumberField({
				required: true,
				nullable: false,
				initial: 0,
				integer: true,
				min: 0,
			}),
			walk: new fields.NumberField({
				required: true,
				nullable: false,
				initial: 6,
				integer: true,
				min: 0,
			}),
		}),
		sizeCategory: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'medium',
			options: ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'],
		}),
		/**
		 * The Wounds track. `max` is typed in rather than worked out: the rules give no formula and
		 * the two published companions disagree, Stabs showing four boxes and Grace five.
		 */
		wounds: new fields.SchemaField({
			max: new fields.NumberField({
				required: true,
				nullable: false,
				initial: 4,
				integer: true,
				min: 1,
			}),
			value: new fields.NumberField({
				required: true,
				nullable: false,
				initial: 0,
				integer: true,
				min: 0,
			}),
		}),
	}),
	description: new fields.HTMLField({ required: true, nullable: false, initial: '' }),
	details: new fields.SchemaField({
		creatureType: new fields.StringField({ required: true, nullable: false, initial: '' }),
		kind: new fields.StringField({
			required: true,
			nullable: false,
			blank: false,
			initial: 'adventuringCompanion' satisfies CompanionKind,
			choices: [...COMPANION_KINDS],
		}),
		level: new fields.StringField({ required: true, nullable: false, initial: '1' }),
		/** The hero this companion belongs to. Empty for one that belongs to the party instead. */
		boundTo: new fields.StringField({ required: true, nullable: false, initial: '' }),
	}),
});

declare namespace NimbleCompanionData {
	type Schema = DataSchema & ReturnType<typeof savingThrows> & ReturnType<typeof CompanionSchema>;

	interface BaseData extends Record<string, any> {}

	interface DerivedData extends Record<string, any> {}
}

/**
 * An NPC that fights alongside the heroes.
 *
 * Adventuring Companions "play simply like a monster's stat block, but with added survivability and
 * utility of a hero", so this is the monster schema plus the two things that sentence adds: a
 * Wounds track, and hit points that scale with level. Sidekicks are the same shape; the rules call
 * them NPCs outright and differ only in level and action count.
 */
class NimbleCompanionData extends foundry.abstract.TypeDataModel<
	NimbleCompanionData.Schema,
	Actor.ConfiguredInstance,
	NimbleCompanionData.BaseData,
	NimbleCompanionData.DerivedData
> {
	static override defineSchema(): NimbleCompanionData.Schema {
		return {
			...CompanionSchema(),
			...currency(),
			...attackSequence(),
			...savingThrows(),
		};
	}
}

export { NimbleCompanionData };
