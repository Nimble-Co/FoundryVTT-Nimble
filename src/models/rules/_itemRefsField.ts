import { withWidget } from './_widgetOption.js';

/** A list of items, each found on the actor by its identifier, picked with the item list widget. */
export function itemRefsField(options: {
	label: string;
	hint: string;
	showWhen: (data: Record<string, unknown>) => boolean;
}) {
	const { fields } = foundry.data;
	return new fields.ArrayField(
		new fields.SchemaField({
			identifier: new fields.StringField({ required: true, nullable: false, initial: '' }),
			name: new fields.StringField({ required: true, nullable: false, initial: '' }),
			img: new fields.StringField({ required: false, nullable: true, initial: null }),
			uuid: new fields.StringField({ required: false, nullable: true, initial: null }),
		}),
		withWidget({
			required: true,
			nullable: false,
			initial: [],
			...options,
			widget: 'itemRefs',
		}) as unknown as never,
	);
}
