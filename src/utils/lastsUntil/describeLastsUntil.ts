import type { HeldAppliesTo, HeldUsedUp } from '#types/heldChange.d.ts';
import {
	type EventSubject,
	type LastsUntilEvent,
	NEXT_TURN_COUNTS,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import getDamageTypeLabel from '../damage/getDamageTypeLabel.js';
import { isRoundSpan } from './momentActorTransform.js';
import { hasPredicate, type Moment, momentCount } from './momentReached.js';

const WORDS = 'NIMBLE.lastsUntilText';

export type Localize = (key: string) => string;
export type Format = (key: string, data: Record<string, string>) => string;

/** Who a moment talks about, as the reader sees them. */
export type Person = { kind: 'you' } | { kind: 'they' } | { kind: 'named'; name: string };

export interface LastsUntilReader {
	holder: Person;
	source: Person;
	/** The creature the effect is tied to. Unnamed, it reads as "the creature they hold". */
	held?: Person;
}

/** A card that puts the effect on its targets: they hold it, you used the card. */
export const CARD_TARGETS_READER: LastsUntilReader = {
	holder: { kind: 'they' },
	source: { kind: 'you' },
};

/** A card that puts the effect on the one who used it. */
export const CARD_SELF_READER: LastsUntilReader = {
	holder: { kind: 'you' },
	source: { kind: 'you' },
};

/** The sheet of the holder. With no source name, or the holder as source, the source is "you". */
export function holderReader(
	sourceName: string | null,
	heldName: string | null = null,
): LastsUntilReader {
	return {
		holder: { kind: 'you' },
		source: sourceName ? { kind: 'named', name: sourceName } : { kind: 'you' },
		...(heldName ? { held: { kind: 'named' as const, name: heldName } } : {}),
	};
}

export type CoreDurationUnits = 'seconds' | 'minutes' | 'hours' | 'days' | 'turns' | 'rounds';

const CORE_UNITS: readonly CoreDurationUnits[] = [
	'seconds',
	'minutes',
	'hours',
	'days',
	'turns',
	'rounds',
];

interface HeldRollLike {
	type?: string;
	disabled?: boolean;
	usedUp?: boolean;
	whichRoll?: HeldAppliesTo;
	meleeOnly?: boolean;
	rangedOnly?: boolean;
	fromSourceOnly?: boolean;
}

/** The attack that uses up an effect's Held Roll rule, if one of its rules is used up. */
export function usedUpOf(system: unknown): HeldUsedUp | null {
	const rules = (system as { rules?: unknown } | null | undefined)?.rules;
	if (!Array.isArray(rules)) return null;
	const rule = (rules as HeldRollLike[]).find(
		(entry) => entry?.type === 'heldRoll' && !entry.disabled && entry.usedUp !== false,
	);
	if (!rule) return null;
	const by = rule.whichRoll ?? 'holderAttacks';
	return {
		by,
		melee: rule.meleeOnly === true,
		...(rule.rangedOnly ? { ranged: true } : {}),
		fromSource: by === 'attacksOnHolder' && rule.fromSourceOnly === true,
	};
}

export interface DescribeInput {
	moments: readonly Moment[];
	/** A Held Roll rule that the next attack uses up; it reads first. */
	usedUp?: HeldUsedUp | null;
	/** A core duration of an older effect or a rule; it reads after the moments. */
	coreDuration?: Partial<Record<CoreDurationUnits, number | null>> | null;
	/** The effect has an Escape DC. */
	escape?: boolean;
	reader: LastsUntilReader;
	localize: Localize;
	format: Format;
}

const READERS: Record<EventSubject, (input: DescribeInput) => Person> = {
	source: (input) => input.reader.source,
	held: (input) =>
		input.reader.held ?? { kind: 'named', name: input.localize(`${WORDS}.heldCreature`) },
	holder: (input) => input.reader.holder,
};

function readerPerson(who: Moment['who'], input: DescribeInput): Person {
	return READERS[who ?? 'holder'](input);
}

function possessive(person: Person, input: DescribeInput): string {
	if (person.kind === 'named') return input.format(`${WORDS}.possessive`, { name: person.name });
	return input.localize(`${WORDS}.${person.kind === 'you' ? 'your' : 'their'}`);
}

function subjectWord(person: Person, input: DescribeInput): string {
	if (person.kind === 'named') return person.name;
	return input.localize(`${WORDS}.${person.kind}`);
}

function verb(event: LastsUntilEvent, person: Person, input: DescribeInput): string {
	const form = person.kind === 'named' ? 'third' : 'base';
	return input.localize(`${WORDS}.event.${event}.${form}`);
}

function objectWord(person: Person, input: DescribeInput): string {
	if (person.kind === 'named') return person.name;
	return input.localize(`${WORDS}.${person.kind === 'you' ? 'you' : 'them'}`);
}

function sameReader(a: Person, b: Person): boolean {
	return a.kind === b.kind && (a.kind !== 'named' || a.name === (b as { name: string }).name);
}

function usedUpPhrase(usedUp: HeldUsedUp, input: DescribeInput): string {
	const { holder, source } = input.reader;
	const attackWord = usedUp.melee ? 'meleeAttack' : usedUp.ranged ? 'rangedAttack' : 'attack';
	const attack = input.localize(`${WORDS}.${attackWord}`);
	let moment: string;
	if (usedUp.by === 'holderAttacks') {
		moment = input.format(`${WORDS}.nextAttack`, { whose: possessive(holder, input), attack });
	} else if (usedUp.fromSource && !sameReader(source, holder)) {
		moment = input.format(`${WORDS}.nextAttackFrom`, {
			whose: possessive(source, input),
			attack,
			whom: objectWord(holder, input),
		});
	} else {
		moment = input.format(`${WORDS}.nextAttackOn`, { attack, whom: objectWord(holder, input) });
	}
	return input.format(`${WORDS}.until`, { moment });
}

function turnPhrase(moment: Moment, input: DescribeInput): string {
	const boundary = input.localize(`${WORDS}.boundary.${moment.boundary ?? 'end'}`);
	const span = moment.span ?? 'nextTurn';
	if (isRoundSpan(span)) {
		return input.format(`${WORDS}.until`, {
			moment: input.format(`${WORDS}.round`, {
				boundary,
				round: input.localize(`${WORDS}.span.${span}`),
			}),
		});
	}
	const count = momentCount(moment);
	let spanWord = input.localize(`${WORDS}.span.${span}`);
	if (count > Math.max(...NEXT_TURN_COUNTS)) {
		spanWord = input.format(`${WORDS}.nextTurnCountMany`, { count: String(count) });
	} else if (count > 1) spanWord = input.localize(`${WORDS}.nextTurnCount.${count}`);
	let whose: string;
	if (moment.clock === 'nextHero') whose = input.localize(`${WORDS}.nextHero`);
	else if (moment.clock === 'any') whose = `${input.localize(`${WORDS}.anyTurn`)} ${spanWord}`;
	else {
		const person = moment.clock === 'source' ? input.reader.source : input.reader.holder;
		whose = `${possessive(person, input)} ${spanWord}`;
	}
	return input.format(`${WORDS}.until`, {
		moment: input.format(`${WORDS}.turn`, { boundary, whose }),
	});
}

function timePhrase(moment: Moment, input: DescribeInput): string {
	const amount = amountOf(moment.units ?? 'rounds', moment.value ?? 1, input);
	return input.format(`${WORDS}.for`, { amount });
}

/** A status id reads as the condition's name; any other text is the name of an effect. */
function gainedName(name: string, input: DescribeInput): string {
	const entries = (CONFIG as { statusEffects?: { id: string; name?: unknown }[] }).statusEffects;
	const entry = (entries ?? []).find((each) => each.id === name.trim());
	return entry?.name ? input.localize(String(entry.name)) : name.trim();
}

/** The verb of an event row, with what is gained or the damage types when it has them. */
function eventAction(
	moment: Moment,
	event: LastsUntilEvent,
	person: Person,
	input: DescribeInput,
): string {
	const form = person.kind === 'named' ? 'third' : 'base';
	if (event === 'gain' || event === 'applyEffect') {
		return input.format(`${WORDS}.event.${event}.${form}`, {
			name: gainedName(moment.effectName, input),
		});
	}
	const types = event === 'takeDamage' ? (moment.damageTypes ?? []) : [];
	if (!types.length) return verb(event, person, input);
	return input.format(`${WORDS}.typedDamage.${form}`, {
		types: types
			.map((type) => getDamageTypeLabel(type).toLocaleLowerCase())
			.join(input.localize(`${WORDS}.orWord`)),
	});
}

function eventPhrase(moment: Moment, input: DescribeInput): string {
	const event = moment.event ?? 'attack';
	if (event === 'effectEnds') {
		const name = moment.effectName.trim();
		return input.format(`${WORDS}.until`, {
			moment: name
				? input.format(`${WORDS}.effectEnds`, { name })
				: input.localize(`${WORDS}.anotherEffectEnds`),
		});
	}
	if (event === 'combatEnd') {
		const count = momentCount(moment);
		const words = count > 1 ? `${WORDS}.combatEndsCount.${count}` : `${WORDS}.combatEnds`;
		return input.format(`${WORDS}.until`, { moment: input.localize(words) });
	}
	if (event === 'tempHpGone') {
		return input.format(`${WORDS}.until`, { moment: input.localize(`${WORDS}.tempHpGone`) });
	}
	const person = readerPerson(moment.who, input);
	const action = eventAction(moment, event, person, input);
	return input.format(`${WORDS}.until`, {
		moment: `${subjectWord(person, input)} ${action}`,
	});
}

function amountOf(units: string, value: number, input: DescribeInput): string {
	return value === 1
		? input.localize(`${WORDS}.units.${units}.one`)
		: input.format(`${WORDS}.units.${units}.many`, { value: String(value) });
}

function corePhrase(input: DescribeInput): string | null {
	const duration = input.coreDuration;
	if (!duration) return null;
	for (const units of CORE_UNITS) {
		const value = duration[units];
		if (typeof value === 'number' && value > 0) {
			return input.format(`${WORDS}.for`, { amount: amountOf(units, value, input) });
		}
	}
	return null;
}

function momentPhrase(moment: Moment, input: DescribeInput): string {
	if (moment.kind === 'turn') return turnPhrase(moment, input);
	if (moment.kind === 'time') return timePhrase(moment, input);
	return eventPhrase(moment, input);
}

function phraseOf(moment: Moment, input: DescribeInput): string {
	const phrase = momentPhrase(moment, input);
	return hasPredicate(moment) ? input.format(`${WORDS}.onlyIf`, { phrase }) : phrase;
}

/**
 * The Lasts Until of an effect as one sentence: "Until the end of their next
 * turn, or until you drop to 0 HP". Empty when nothing ends the effect.
 */
export function describeLastsUntil(input: DescribeInput): string {
	const phrases = [
		...(input.usedUp ? [usedUpPhrase(input.usedUp, input)] : []),
		...input.moments.map((moment) => phraseOf(moment, input)),
	];
	const core = corePhrase(input);
	if (core) phrases.push(core);
	if (!phrases.length && input.escape) {
		phrases.push(
			input.format(`${WORDS}.until`, {
				moment: `${subjectWord(input.reader.holder, input)} ${input.localize(`${WORDS}.escape`)}`,
			}),
		);
	}
	const sentence = phrases.join(input.localize(`${WORDS}.or`));
	return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}
