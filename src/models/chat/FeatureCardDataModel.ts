import { type ActivationCardSchema, activationCardFields } from './activationCard.js';
import { migrateIncomingReactions } from './common.js';

const { fields } = foundry.data;

const featureCardSchema = () => ({
	class: new fields.StringField({ required: true, nullable: false, initial: '' }),
	description: new fields.HTMLField({ required: false, initial: '', nullable: false }),
	featureType: new fields.StringField({ required: true, nullable: false, initial: '' }),
	name: new fields.StringField({ required: true, nullable: false }),
	attackType: new fields.StringField({
		required: true,
		nullable: false,
		blank: true,
		initial: '',
		choices: ['', 'reach', 'range'],
	}),
	attackDistance: new fields.NumberField({
		required: true,
		nullable: false,
		initial: 1,
		min: 0,
		integer: true,
	}),
});

declare namespace NimbleFeatureCardData {
	type Schema = DataSchema & ActivationCardSchema & ReturnType<typeof featureCardSchema>;
	interface BaseData extends Record<string, unknown> {}
	interface DerivedData extends Record<string, unknown> {}
}

class NimbleFeatureCardData extends foundry.abstract.TypeDataModel<
	NimbleFeatureCardData.Schema,
	ChatMessage.ConfiguredInstance,
	NimbleFeatureCardData.BaseData,
	NimbleFeatureCardData.DerivedData
> {
	static override defineSchema(): NimbleFeatureCardData.Schema {
		return {
			...activationCardFields(),
			...featureCardSchema(),
		};
	}

	static override migrateData(source: Record<string, unknown>): Record<string, unknown> {
		migrateIncomingReactions(source);
		return super.migrateData(source);
	}
}

export { NimbleFeatureCardData };
