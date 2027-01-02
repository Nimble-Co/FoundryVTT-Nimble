import { withWidget } from '../rules/_widgetOption.js';
import {
	CLOCKS,
	EVENT_SUBJECTS,
	LASTS_UNTIL_EVENTS,
	LASTS_UNTIL_KINDS,
	TIME_UNITS,
	TURN_BOUNDARIES,
	TURN_SPANS,
} from './nimbleEffectChoices.js';

const { fields } = foundry.data;

/** A moment's fields are edited directly wherever a rule authors one, so each needs its own label. */
const momentLabels = (field: string) => ({
	label: `NIMBLE.moments.${field}.label`,
	hint: `NIMBLE.moments.${field}.hint`,
});

const nullableChoice = (choices: readonly string[], field?: string) =>
	new fields.StringField({
		required: true,
		nullable: true,
		initial: null,
		choices: [...choices],
		...(field ? momentLabels(field) : {}),
	});

const choice = <Choice extends string>(
	choices: readonly Choice[],
	initial: Choice,
	field?: string,
) =>
	new fields.StringField({
		required: true,
		nullable: false,
		blank: false,
		initial,
		choices: [...choices],
		...(field ? momentLabels(field) : {}),
	});

/** One moment that ends the effect. Fields that belong to another kind stay null or blank. */
const momentSchema = (forRule = false) =>
	new fields.SchemaField({
		kind: choice(LASTS_UNTIL_KINDS, 'turn', 'kind'),
		boundary: nullableChoice(TURN_BOUNDARIES, 'boundary'),
		clock: nullableChoice(CLOCKS, 'clock'),
		span: nullableChoice(TURN_SPANS, 'span'),
		value: new fields.NumberField({
			required: true,
			nullable: true,
			initial: null,
			integer: true,
			min: 1,
			...momentLabels('value'),
		}),
		units: nullableChoice(TIME_UNITS, 'units'),
		who: nullableChoice(EVENT_SUBJECTS, 'who'),
		event: forRule
			? new fields.StringField({
					required: true,
					nullable: true,
					initial: null,
					...momentLabels('event'),
					choices: () =>
						Object.fromEntries(
							LASTS_UNTIL_EVENTS.map((event) => [
								event,
								`NIMBLE.rules.changeEffect.moments.choices.${event}`,
							]),
						),
				})
			: nullableChoice(LASTS_UNTIL_EVENTS, 'event'),
		effectName: new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			...momentLabels('effectName'),
		}),
		damageTypes: new fields.ArrayField(
			new fields.StringField({ required: true, nullable: false, blank: false }),
			{ required: true, nullable: false, initial: () => [], ...momentLabels('damageTypes') },
		),
		/** The condition rows of "only if a condition is true". Empty: in every case. */
		predicate: new fields.ObjectField(
			withWidget({
				widget: 'predicate',
				required: true,
				nullable: false,
				initial: () => ({}),
				...momentLabels('predicate'),
			}),
		),
	});

export { choice, momentSchema };
