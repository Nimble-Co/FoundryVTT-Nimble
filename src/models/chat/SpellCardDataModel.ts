import { type ActivationCardSchema, activationCardFields } from './activationCard.js';
import { concentration, migrateIncomingReactions, optionNotes } from './common.js';

const { fields } = foundry.data;

const spellCardSchema = () => ({
	description: new fields.SchemaField({
		baseEffect: new fields.HTMLField({ required: false, initial: '', nullable: false }),
		higherLevelEffect: new fields.HTMLField({ required: false, initial: '', nullable: false }),
		upcastEffect: new fields.HTMLField({ required: false, initial: '', nullable: false }),
	}),
	school: new fields.StringField({ required: true, initial: '', nullable: false }),
	spellName: new fields.StringField({ required: true, initial: '', nullable: false }),
	tier: new fields.NumberField({
		required: true,
		initial: 0,
		min: 0,
		max: 9,
		nullable: false,
	}),
	upcast: new fields.ObjectField({ required: false, nullable: true, initial: null }),
	/**
	 * The mana the cast spent on the spell, after free casts and less mana. An option's mana
	 * is not in it. With Resource Spending off, the mana the cast would have spent.
	 */
	castManaSpent: new fields.NumberField({
		required: true,
		nullable: false,
		initial: 0,
		min: 0,
		integer: true,
	}),
});

declare namespace NimbleSpellCardData {
	type Schema = DataSchema &
		ActivationCardSchema &
		ReturnType<typeof concentration> &
		ReturnType<typeof optionNotes> &
		ReturnType<typeof spellCardSchema>;
	interface BaseData extends Record<string, unknown> {}
	interface DerivedData extends Record<string, unknown> {}
}

class NimbleSpellCardData extends foundry.abstract.TypeDataModel<
	NimbleSpellCardData.Schema,
	ChatMessage.ConfiguredInstance,
	NimbleSpellCardData.BaseData,
	NimbleSpellCardData.DerivedData
> {
	static override defineSchema(): NimbleSpellCardData.Schema {
		return {
			...activationCardFields(),
			...concentration(),
			...optionNotes(),
			...spellCardSchema(),
		};
	}

	static override migrateData(source: Record<string, unknown>): Record<string, unknown> {
		migrateIncomingReactions(source);
		return super.migrateData(source);
	}
}

export { NimbleSpellCardData };
