import type { WeaponAttack } from '#types/weaponAttack.d.ts';
import type {
	CompanionChoice,
	OptionReleases,
} from '#utils/classProgression/planSubclassOptions.ts';
import { NimbleBaseItemData } from './BaseItemDataModel.js';
import { activation } from './common.js';

const { fields } = foundry.data;

const schema = () => ({
	description: new fields.HTMLField({ required: true, initial: '', nullable: false }),
	featureType: new fields.StringField({ required: true, nullable: false, initial: 'class' }),
	class: new fields.StringField({ required: true, nullable: false, initial: '' }),
	group: new fields.StringField({ required: true, nullable: false, initial: '' }),
	subclass: new fields.BooleanField({
		required: false,
		nullable: false,
		initial: false,
	}),
	gainedAtLevel: new fields.NumberField({
		required: false,
		nullable: true,
		initial: null,
		integer: true,
		min: 1,
		max: 20,
	}),
	gainedAtLevels: new fields.ArrayField(
		new fields.NumberField({
			required: true,
			nullable: false,
			integer: true,
			min: 1,
			max: 20,
		}),
		{
			required: false,
			nullable: false,
			initial: [],
		},
	),
	selectionCountByLevel: new fields.ObjectField({
		required: false,
		nullable: false,
		initial: {},
	}),
	companionName: new fields.StringField({ initial: '', nullable: false }),
	companionKind: new fields.StringField({ initial: '', nullable: false }),
	levelUpOptions: new fields.ArrayField(
		new fields.SchemaField({
			id: new fields.StringField({ required: true, nullable: false, initial: '' }),
			label: new fields.StringField({ required: true, nullable: false, initial: '' }),
			rules: new fields.ArrayField(new fields.ObjectField({ required: true, nullable: false }), {
				required: false,
				nullable: false,
				initial: () => [],
			}),
			selectionGroups: new fields.ArrayField(
				new fields.StringField({ required: true, nullable: false }),
				{ required: false, nullable: false, initial: () => [] },
			),
			selectionCount: new fields.NumberField({
				required: false,
				nullable: false,
				initial: 1,
				integer: true,
				min: 1,
			}),
			applyAtLevels: new fields.ArrayField(
				new fields.NumberField({ required: true, nullable: false, integer: true }),
				{ required: false, nullable: false, initial: () => [] },
			),
			companion: new fields.SchemaField(
				{
					group: new fields.StringField({ initial: '', nullable: false }),
					count: new fields.NumberField({ initial: 0, integer: true, min: 0, nullable: false }),
					abilities: new fields.ArrayField(new fields.StringField({ nullable: false })),
					creatureLabel: new fields.StringField({ initial: '', nullable: false }),
					creatures: new fields.ArrayField(new fields.StringField({ nullable: false })),
					image: new fields.StringField({ initial: '', nullable: false }),
				},
				{ required: false, nullable: true, initial: null },
			),
			releases: new fields.SchemaField(
				{
					group: new fields.StringField({ required: true, nullable: false, initial: '' }),
					count: new fields.NumberField({
						required: true,
						nullable: false,
						initial: 0,
						integer: true,
						min: 0,
					}),
				},
				{ required: false, nullable: false },
			),
		}),
		{ required: false, nullable: false, initial: () => [] },
	),
});

declare namespace NimbleFeatureData {
	type Schema = NimbleBaseItemData.Schema &
		ReturnType<typeof activation> &
		ReturnType<typeof schema>;
	type BaseData = NimbleBaseItemData.BaseData;
	type DerivedData = NimbleBaseItemData.DerivedData;
}

class NimbleFeatureData extends NimbleBaseItemData<
	NimbleFeatureData.Schema,
	NimbleFeatureData.BaseData,
	NimbleFeatureData.DerivedData
> {
	declare description: string;

	declare featureType: string;

	declare class: string;

	declare group: string;

	declare subclass: boolean;

	declare gainedAtLevel: number | null;

	declare gainedAtLevels: number[];

	declare selectionCountByLevel: Record<string, number>;

	declare companionName: string;
	declare companionKind: string;
	declare levelUpOptions: Array<{
		id: string;
		label: string;
		rules: Array<Record<string, unknown>>;
		selectionGroups: string[];
		selectionCount: number;
		applyAtLevels: number[];
		companion: CompanionChoice | null;
		releases: OptionReleases;
	}>;

	declare activation: {
		showDescription: boolean;
		skipRollDialog: boolean;
		chooseOne: boolean;
		acquireTargetsFromTemplate: boolean;
		cost: { details: string; quantity: number; type: string; isReaction: boolean };
		duration: { details: string; quantity: number; type: string };
		effects: Record<string, unknown>[];
		weaponAttack: WeaponAttack;
		halfRange: boolean;
		targets: {
			count: number;
			singleTargetAttack: boolean;
			restrictions: string;
			attackType: '' | 'reach' | 'range';
			distance: number;
		};
		template: { length: number; radius: number; shape: string; width: number };
	};

	/** @inheritDoc */
	static override defineSchema(): NimbleFeatureData.Schema {
		return {
			...NimbleBaseItemData.defineSchema(),
			...activation(),
			...schema(),
		};
	}
}

export { NimbleFeatureData };
