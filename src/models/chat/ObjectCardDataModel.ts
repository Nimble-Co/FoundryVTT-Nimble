import { type ActivationCardSchema, activationCardFields } from './activationCard.js';
import { concentration, migrateIncomingReactions } from './common.js';

const { fields } = foundry.data;

const objectCardSchema = () => ({
	description: new fields.SchemaField({
		public: new fields.HTMLField({ required: false, initial: '', nullable: false }),
		unidentified: new fields.HTMLField({ required: false, initial: '', nullable: false }),
	}),
	name: new fields.SchemaField({
		public: new fields.StringField({ required: true, nullable: false }),
		unidentified: new fields.StringField({ required: true, nullable: false }),
	}),
	isIdentified: new fields.BooleanField({ required: true, nullable: false }),
	objectType: new fields.StringField({ required: true, nullable: false, initial: '' }),
	properties: new fields.ArrayField(new fields.StringField({ required: true, nullable: false }), {
		required: true,
		nullable: false,
	}),
});

declare namespace NimbleObjectCardData {
	type Schema = DataSchema &
		ActivationCardSchema &
		ReturnType<typeof concentration> &
		ReturnType<typeof objectCardSchema>;
	interface BaseData extends Record<string, unknown> {}
	interface DerivedData extends Record<string, unknown> {}
}

class NimbleObjectCardData extends foundry.abstract.TypeDataModel<
	NimbleObjectCardData.Schema,
	ChatMessage.ConfiguredInstance,
	NimbleObjectCardData.BaseData,
	NimbleObjectCardData.DerivedData
> {
	static override defineSchema(): NimbleObjectCardData.Schema {
		return {
			...activationCardFields(),
			...concentration(),
			...objectCardSchema(),
		};
	}

	static override migrateData(source: Record<string, unknown>): Record<string, unknown> {
		migrateIncomingReactions(source);
		return super.migrateData(source);
	}
}

export { NimbleObjectCardData };
