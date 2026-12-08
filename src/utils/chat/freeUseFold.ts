import type {
	CardEvent,
	CardEventMoment,
	CardEventText,
	CardEventValue,
	EventHost,
	EventHostCard,
	EventSink,
	FreeUseHost,
} from '#types/cardEvent.d.ts';
import type { EffectNode, PoolNode } from '#types/effectTree.js';
import { facesText } from '#utils/dicePool/poolEvents.js';
import { cardSchemaHas } from '#utils/documents/cardSchemaHas.js';
import { flattenEffectsTree } from '#utils/treeManipulation/flattenEffectsTree.js';
import { showsOnCard } from '#utils/useItemStep/showsOnCard.js';
import { activationEventsOf, cardEventId } from './activationEvents.js';
import { cardEventLink } from './cardEventLink.ts';
import {
	addCardEvents,
	addMomentEvents,
	type CardReaders,
	canHost,
	gmReaders,
	momentCard,
	replaceCardEvent,
} from './cardEvents.js';
import type { FreeUseReason } from './freeUseReason.js';
import {
	addInlineUse,
	cardOf,
	type InlineUseSource,
	rootCardOf,
	writeInlineUse,
} from './inlineUses.js';

const WORDS = 'NIMBLE.chat.events.freeUse';

interface UseCardSystem {
	targets?: string[];
	activation?: {
		effects?: EffectNode[];
		acquireTargetsFromTemplate?: boolean;
		template?: { shape?: string | null };
	} | null;
}

/** A step a reader can click, a text to read, or a move a token carries: the card must be there. */
function needsTheCard(node: EffectNode): boolean {
	switch (node.type) {
		case 'damage':
		case 'damageOutcome':
		case 'healing':
		case 'savingThrow':
		case 'move':
			return true;
		case 'applyEffect':
			return node.recipient !== 'self' || !!node.waitsForClick;
		case 'endConditions':
		case 'wound':
			return node.recipient !== 'self';
		case 'note':
			return !!node.text?.trim();
		case 'useItem':
			return showsOnCard(node);
		default:
			return false;
	}
}

/**
 * Whether the card of a use would have something to click or read: a target, a damage, healing or
 * save step, an Apply Effect, Wound or End Conditions step for targets, a move, a note, a Use an
 * Item button or text, or an area to place. Self Apply Effect, Wound and End Conditions steps and pool steps need no card.
 */
export function useCardHasSomethingToClick(system: UseCardSystem | null | undefined): boolean {
	if ((system?.targets?.length ?? 0) > 0) return true;
	const activation = system?.activation;
	if (activation?.acquireTargetsFromTemplate && activation.template?.shape) return true;
	return flattenEffectsTree(activation?.effects ?? []).some(needsTheCard);
}

function poolResult(node: PoolNode): CardEventText | null {
	const result = node.result;
	if (!result?.applied) return null;
	const pool = result.poolLabel || node.poolIdentifier;
	if (node.poolType === 'dice') {
		const faces = result.faces ?? [];
		if (faces.length < 1) return { key: `${WORDS}.poolEmpty`, data: { pool } };
		return { key: `${WORDS}.poolNow`, data: { pool, value: facesText(faces) } };
	}
	return { key: `${WORDS}.poolNow`, data: { pool, value: result.newCount ?? 0 } };
}

/** What the use left, as the line shows it: the pools it changed. Null when it changed none. */
export function useResults(effects: EffectNode[] | undefined): CardEventText | null {
	const results = flattenEffectsTree(effects ?? [])
		.filter((node): node is PoolNode => node.type === 'pool')
		.map(poolResult)
		.filter((text): text is CardEventText => !!text);
	if (results.length < 1) return null;
	return results.reduce((first, second) => ({
		key: `${WORDS}.results`,
		data: { first, second },
	}));
}

function reasonText(reason: FreeUseReason): CardEventText {
	return { key: reason.key, data: reason.data as Record<string, CardEventValue> | undefined };
}

/** Why the use was free: the trigger and the feature, when the reason names them. */
function causeOf(reason: FreeUseReason): CardEventText {
	const data = reason.data ?? {};
	if (data.trigger && data.feature) {
		return {
			key: `${WORDS}.cause`,
			data: { trigger: data.trigger as CardEventValue, feature: data.feature as CardEventValue },
		};
	}
	return reasonText(reason);
}

export interface FreeUseLineInput {
	actorName: string;
	/** The creature that used the item, so its player sees the line. */
	actorUuid?: string | null;
	item: { name?: string | null; uuid?: string | null; img?: string | null };
	reason: FreeUseReason;
	effects?: EffectNode[];
	/** The use spent some of its costs, so the line does not say "for free". */
	paid?: boolean;
	/** The Inline Use that the line heads. */
	useId?: string;
}

/** The one line of a free use: it heads its Inline Use, or stands for a use with nothing to click. */
export function freeUseEvent(input: FreeUseLineInput): CardEvent {
	const cause = causeOf(input.reason);
	const results = useResults(input.effects);
	return {
		id: cardEventId('freeUse'),
		kind: 'freeUse',
		...(input.item.img ? { img: input.item.img } : { icon: 'fa-solid fa-forward' }),
		text: {
			key: input.paid ? `${WORDS}.textPaid` : `${WORDS}.text`,
			data: { name: input.actorName, item: cardEventLink(input.item.name, input.item.uuid) },
		},
		cause: results ? { key: `${WORDS}.causeWithResults`, data: { cause, results } } : cause,
		...(input.useId ? { useId: input.useId } : {}),
		...(input.actorUuid ? { about: [input.actorUuid] } : {}),
		at: Date.now(),
	};
}

function hasOfferLine(events: CardEvent[]): boolean {
	return events.some((event) => event.action?.kind === 'movementOffer');
}

interface SinkContext {
	gmOnly: boolean;
	/** The creature of the use, whose open use a step use goes in. */
	actor?: { uuid?: string | null; id?: string | null } | null;
}

/**
 * Where the lines of a free use go: the host card, the card of the host moment, or the open use that
 * it is a step of. Null when the host card is gone or cannot show a line for the GMs only, or the use
 * is for the GMs only and is a step of another use. A line with a move needs a card that stores offers.
 */
export function freeUseSink(host: FreeUseHost, { gmOnly, actor }: SinkContext): EventSink | null {
	if ('parentUse' in host) {
		const parent = gmOnly ? null : activationEventsOf(actor);
		return parent ? (events) => parent.add(events) : null;
	}
	if ('cardId' in host) {
		const card = cardOf(host.cardId) as unknown as EventHostCard | undefined;
		if (!card || !canHost(card, { gmOnly })) return null;
		if (!gmOnly && (card.whisper?.length ?? 0) > 0) return null;
		return async (events) => {
			if (hasOfferLine(events) && !cardSchemaHas(card.type, 'movementOffers')) return false;
			return addCardEvents(card, events);
		};
	}
	const whisper = gmOnly ? gmReaders() : [];
	return (events) => addMomentEvents(host.moment, events, { whisper });
}

/**
 * Where the other lines of a folded free use go: the card that took its line. A step use has no card
 * yet, so what it ends goes on a card of its own.
 */
export function freeUseEventHost(host: FreeUseHost, { gmOnly }: { gmOnly: boolean }): EventHost {
	if ('parentUse' in host) return {};
	if ('cardId' in host) return { id: host.cardId };
	return { moment: host.moment, whisper: gmOnly ? gmReaders() : [] };
}

/** Who reads a card: null for everyone, else its whisper list and its author. */
function readersOf(card: CardReaders): Set<string> | null {
	const whisper = whisperOf(card);
	if (whisper.length < 1) return null;
	const author = typeof card.author === 'string' ? card.author : card.author?.id;
	return new Set(author ? [...whisper, author] : whisper);
}

function sameReaders(card: CardReaders, use: CardReaders): boolean {
	const host = readersOf(card);
	const own = readersOf(use);
	if (!host || !own) return host === own;
	return host.size === own.size && [...own].every((id) => host.has(id));
}

function whisperOf(readers: CardReaders): string[] {
	return (readers.whisper ?? []).filter((id): id is string => !!id);
}

interface InlineUseContext {
	gmOnly: boolean;
	/** Who reads the use: its whisper list and its author. */
	readers: CardReaders;
}

/** Where a free use is stored as an Inline Use, with its lines. */
export interface InlineUsePlace {
	/** Stores the use, then its lines. False when nothing was stored: the use keeps its own card. */
	store(source: InlineUseSource, lines: CardEvent[]): Promise<boolean>;
	/** Where the lines that come later go. */
	sink: EventSink;
	/** Where what the use ends goes. */
	eventHost: EventHost;
}

function cardPlace(card: EventHostCard & { id: string }): InlineUsePlace {
	const sink: EventSink = (events) => addCardEvents(card, events);
	return {
		sink,
		eventHost: { id: card.id },
		async store(source, lines) {
			if (hasOfferLine(lines) && !cardSchemaHas(card.type, 'movementOffers')) return false;
			if (!(await addInlineUse(card as never, source))) return false;
			if (lines.length < 1 || (await sink(lines))) return true;
			// A use with no line to head it is not seen, so it keeps a card of its own.
			await writeInlineUse(card as never, source._id, null);
			return false;
		},
	};
}

/** The card of the moment is made by its first line, so the use is stored after that line. */
function momentPlace(moment: CardEventMoment, whisper: string[]): InlineUsePlace {
	const sink: EventSink = (events) => addMomentEvents(moment, events, { whisper });
	return {
		sink,
		eventHost: { moment, whisper },
		async store(source, [first, ...rest]) {
			if (!first || !(await sink([first]))) return false;
			const card = momentCard(moment.key, whisper);
			if (!card || !(await addInlineUse(card as never, source))) {
				if (card) await replaceCardEvent(card, first.id, null);
				return false;
			}
			if (rest.length > 0) await sink(rest);
			return true;
		},
	};
}

/**
 * Where a free use goes as an Inline Use: on its host card, or on the card of its host moment. A use
 * that an Inline Use started goes on the same host card. Null when the host card is gone or is read
 * by other users than the use, or the use is a step of another use.
 */
export function inlineUsePlace(
	host: FreeUseHost,
	{ gmOnly, readers }: InlineUseContext,
): InlineUsePlace | null {
	if ('parentUse' in host) return null;
	if ('moment' in host) return momentPlace(host.moment, gmOnly ? gmReaders() : whisperOf(readers));
	const card = rootCardOf<EventHostCard>(host.cardId);
	if (!card?.id) return null;
	const fits = gmOnly ? canHost(card, { gmOnly }) : sameReaders(card as CardReaders, readers);
	return fits ? cardPlace(card as EventHostCard & { id: string }) : null;
}
