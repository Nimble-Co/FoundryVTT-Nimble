import { SYSTEM_ID } from '#system';
import type { ApplyEffectNode, EffectNode, MoveNode } from '#types/effectTree.js';
import type {
	ArmedMovementOffer,
	MovementOffer,
	MovementOfferState,
	OfferActor,
	OfferCard,
} from '#types/movement.js';
import { everyCard } from '#utils/chat/inlineUses.js';
import { isMovementOffersAutomationEnabled } from '../../settings/automationSettings.js';
import { appliedRecord, withAppliedRecord } from '../chat/appliedEffectsFlag.js';
import type { SaveRunOutcome } from '../rolls/saveRuns.js';
import { flattenEffectsTree } from '../treeManipulation/flattenEffectsTree.js';
import { resolveMoveDistance } from './resolveMoveDistance.js';

export interface OfferToken {
	name: string;
	/** The token's movement mode, as the player set it in the Token HUD. */
	movementAction?: string | null;
	actor?: (OfferActor & { rules?: Iterable<unknown> }) | null;
}

export interface OfferLookups {
	resolveToken?: (uuid: string) => OfferToken | null;
	resolveActor?: (id: string) => OfferActor | null;
	/** The feature user, when the caller already holds it. */
	source?: OfferActor | null;
}

function resolveTokenByUuid(uuid: string): OfferToken | null {
	// A uuid from another client that does not resolve here is a missing token, not an error.
	const token = fromUuidSync(uuid as Parameters<typeof fromUuidSync>[0], { strict: false });
	return (token as unknown as OfferToken | null) ?? null;
}

function resolveActorById(id: string): OfferActor | null {
	return (game.actors?.get(id) as unknown as OfferActor | undefined) ?? null;
}

/** The uuid of the token that speaks for the card, when it names one. */
export function speakerTokenUuid(card: Pick<OfferCard, 'speaker'>): string | null {
	const speaker = card.speaker;
	return speaker?.scene && speaker.token ? `Scene.${speaker.scene}.Token.${speaker.token}` : null;
}

const ATTACK_OUTCOMES = new Set(['criticalHit', 'hit', 'miss']);

export function isSaveOutcome(context: string): boolean {
	return context === 'failedSave' || context === 'passedSave' || context.startsWith('failedSaveBy');
}

/** The attack outcomes the card knows, read as the card reads them: a critical hit is also a hit. */
function cardOutcomes(card: OfferCard): Set<string> {
	if (card.system?.isCritical) return new Set(['criticalHit', 'hit']);
	if (card.system?.isMiss) return new Set(['miss']);
	return new Set(['hit']);
}

interface OfferedMoveNode {
	node: MoveNode;
	conditional: boolean;
}

/** The Apply Effect nodes that give a move, by the id of that move. */
export function moveGivers(nodes: EffectNode[]): Map<string, ApplyEffectNode[]> {
	const givers = new Map<string, ApplyEffectNode[]>();
	for (const node of nodes) {
		if (node.type !== 'applyEffect' || !node.moveNodeId) continue;
		givers.set(node.moveNodeId, [...(givers.get(node.moveNodeId) ?? []), node]);
	}
	return givers;
}

/** The move nodes that wait until one of the Apply Effect nodes that give them has applied. */
function waitingMoves(card: OfferCard, nodes: EffectNode[]): Set<string> {
	const hasApplied = (node: ApplyEffectNode) => !!appliedRecord(card.flags, node.id)?.length;
	return new Set(
		[...moveGivers(nodes)].filter(([, givers]) => !givers.some(hasApplied)).map(([id]) => id),
	);
}

/** Whether the node of the card is an Apply Effect node that gives a move. */
export function givesMove(card: OfferCard, nodeId: string): boolean {
	const node = flattenEffectsTree(card.system?.activation?.effects ?? []).find(
		(entry) => entry.id === nodeId,
	);
	return node?.type === 'applyEffect' && !!node.moveNodeId;
}

/** The card's Movement Offers once the record of the Apply Effect node is `record`. */
export function offersWithAppliedRecord(
	card: OfferCard,
	nodeId: string,
	record: readonly unknown[],
	lookups: OfferLookups = {},
): MovementOffer[] {
	const flags = withAppliedRecord(card.flags, nodeId, record);
	return reconcileMovementOffers({ ...card, flags }, lookups);
}

/**
 * The move nodes that make offers on this card. A node under an attack outcome
 * that did not occur makes none, and nor does a node that an Apply Effect node
 * gives before that effect applies. A node under a save outcome is conditional:
 * the card does not know each target's save.
 */
function offeredMoveNodes(card: OfferCard): OfferedMoveNode[] {
	const nodes = flattenEffectsTree(card.system?.activation?.effects ?? []);
	const byId = new Map(nodes.map((node) => [node.id, node]));
	const outcomes = cardOutcomes(card);
	const waiting = waitingMoves(card, nodes);

	const offered: OfferedMoveNode[] = [];
	for (const node of nodes) {
		if (node.type !== 'move' || node.recipient === 'savers' || waiting.has(node.id)) continue;
		let occurs = true;
		let conditional = false;
		const seen = new Set<EffectNode>();
		for (
			let cursor: EffectNode | undefined = node;
			cursor?.parentNode && !seen.has(cursor);
			cursor = byId.get(cursor.parentNode)
		) {
			seen.add(cursor);
			const context = cursor.parentContext ?? '';
			if (ATTACK_OUTCOMES.has(context) && !outcomes.has(context)) occurs = false;
			if (isSaveOutcome(context)) conditional = true;
		}
		if (occurs) offered.push({ node, conditional });
	}
	return offered;
}

interface DistanceRule {
	type?: string;
	multiplier?: number;
	movementMode?: string;
	test?: () => boolean;
}

/**
 * How many times as far Forced Movement moves this creature: the highest multiplier of its
 * Forced Movement Distance rules for the token's movement mode, or 1 with none.
 */
function forcedMovementMultiplier(
	actor: { rules?: Iterable<unknown> } | null | undefined,
	movementAction: string | null | undefined,
): number {
	const multipliers: number[] = [];
	for (const rule of (actor?.rules ?? []) as Iterable<DistanceRule>) {
		if (rule.type !== 'forcedMovementDistance') continue;
		const mode = rule.movementMode || 'any';
		if (mode !== 'any' && mode !== movementAction) continue;
		if (rule.test && !rule.test()) continue;
		const multiplier = Number(rule.multiplier);
		if (Number.isFinite(multiplier) && multiplier >= 0) multipliers.push(multiplier);
	}
	return multipliers.length ? Math.max(...multipliers) : 1;
}

/**
 * The distance of one offer. Forced Movement is multiplied by the moved creature's Forced
 * Movement Distance for its token's mode now, before a wall or a creature shortens the move.
 */
function offeredSpaces(node: MoveNode, source: OfferActor, token: OfferToken): number {
	const spaces = resolveMoveDistance(node, source, token.actor as OfferActor);
	if (node.kind !== 'forced') return spaces;
	return Math.floor(spaces * forcedMovementMultiplier(token.actor, token.movementAction));
}

/** The token uuids a move node applies to on this card. */
export function moveNodeRecipients(card: OfferCard, node: MoveNode): string[] {
	if (node.recipient === 'self') {
		const uuid = speakerTokenUuid(card);
		return uuid ? [uuid] : [];
	}
	return card.system?.targets ?? [];
}

export function movementOfferId(nodeId: string, tokenUuid: string): string {
	return `${nodeId}.${tokenUuid.split('.').at(-1) ?? ''}`;
}

type MakeOffer = (
	node: MoveNode,
	tokenUuid: string,
	id: string,
	conditional: boolean,
) => MovementOffer | null;

/** Works out new offers of the card, each from the feature user's data and the mover's. */
function offerMaker(card: OfferCard, lookups: OfferLookups): MakeOffer {
	const resolveToken = lookups.resolveToken ?? resolveTokenByUuid;
	const resolveActor = lookups.resolveActor ?? resolveActorById;
	let source = lookups.source;
	const findSource = (): OfferActor | null => {
		if (source !== undefined) return source;
		const speakerUuid = speakerTokenUuid(card);
		const actorId = card.speaker?.actor;
		source =
			(speakerUuid ? resolveToken(speakerUuid)?.actor : null) ??
			(actorId ? resolveActor(actorId) : null);
		return source;
	};
	return (node, tokenUuid, id, conditional) => {
		const token = resolveToken(tokenUuid);
		const sourceActor = findSource();
		if (!token?.actor || !sourceActor) return null;
		return {
			id,
			nodeId: node.id,
			tokenUuid,
			name: token.name,
			kind: node.kind,
			spaces: offeredSpaces(node, sourceActor, token),
			ignoreDifficultTerrain: node.kind !== 'free' || node.ignoreDifficultTerrain,
			...(node.kind === 'teleport' ? { sightOnly: !!node.sightOnly } : {}),
			state: 'open',
			usedBy: null,
			movedSpaces: null,
			stopped: false,
			conditional,
		};
	};
}

/**
 * The card's Movement Offers once its recipients or its outcome are set or
 * changed. Each offer is worked out once, when it is first made, so a later
 * change to either creature does not move the number on the card. An offer of
 * zero spaces stays only as that record: no token carries it, the card does not
 * list it, and it never lapses. A settled offer stays as the record of what
 * happened; an open or untracked one goes with its recipient, or with the
 * outcome that made it. An offer of an Events line is not the card's to drop.
 */
export function reconcileMovementOffers(
	card: OfferCard,
	lookups: OfferLookups = {},
): MovementOffer[] {
	const existing = card.system?.movementOffers ?? [];
	const nodes = offeredMoveNodes(card);
	const makeOffer = offerMaker(card, lookups);

	const wanted = new Set<string>();
	const made: MovementOffer[] = [];
	for (const { node, conditional } of nodes) {
		for (const tokenUuid of moveNodeRecipients(card, node)) {
			const id = movementOfferId(node.id, tokenUuid);
			wanted.add(id);
			if (existing.some((offer) => offer.id === id)) continue;
			const offer = makeOffer(node, tokenUuid, id, conditional);
			if (offer) made.push(offer);
		}
	}

	// An offer of a line on the card has no move node in the card's activation, and the offers of
	// a move for each creature that fails follow the saves: both stay.
	const cardNodes = new Set(
		flattenEffectsTree(card.system?.activation?.effects ?? [])
			.filter((node) => node.type === 'move' && node.recipient !== 'savers')
			.map((node) => node.id),
	);
	const kept = existing.filter(
		(offer) =>
			wanted.has(offer.id) ||
			!cardNodes.has(offer.nodeId) ||
			(offer.state !== 'open' && offer.state !== 'untracked'),
	);
	return [...kept, ...made];
}

/** A save that a card's save step asked for, and its result now. */
export interface SaverMoveSave {
	saveNodeId: string;
	/** The save card. */
	messageId: string;
	/** The token of the creature that saved, or null when the card cannot tell. */
	tokenUuid: string | null;
	outcome: SaveRunOutcome;
}

const BRANCH_OF_OUTCOME = { fail: 'failedSave', pass: 'passedSave' } as const;

/**
 * The card's offers once a save has a result: each move for each creature that fails makes one
 * offer for each failed save, to the creature that saved. A result that changes takes back an
 * offer that is still open; a move that was made stays. Null when nothing changes.
 */
export function saverMoveOffers(
	card: OfferCard,
	save: SaverMoveSave,
	lookups: OfferLookups = {},
): MovementOffer[] | null {
	const { tokenUuid } = save;
	const moves = flattenEffectsTree(card.system?.activation?.effects ?? []).filter(
		(node): node is MoveNode =>
			node.type === 'move' && node.recipient === 'savers' && node.parentNode === save.saveNodeId,
	);
	if (!tokenUuid || moves.length === 0) return null;

	const branch = save.outcome === 'unknown' ? null : BRANCH_OF_OUTCOME[save.outcome];
	const makeOffer = offerMaker(card, lookups);
	let offers = card.system?.movementOffers ?? [];
	let changed = false;
	for (const move of moves) {
		const id = `${movementOfferId(move.id, tokenUuid)}.${save.messageId}`;
		const current = offers.find((offer) => offer.id === id);
		if (move.parentContext === branch) {
			const made = current ? null : makeOffer(move, tokenUuid, id, false);
			if (made) {
				offers = [...offers, made];
				changed = true;
			}
		} else if (current && (current.state === 'open' || current.state === 'untracked')) {
			offers = offers.filter((offer) => offer !== current);
			changed = true;
		}
	}
	return changed ? offers : null;
}

/** The offer each token carries in the chat log, until a chat message changes. */
let armedOffers: Map<string, ArmedMovementOffer> | null = null;

/** When each move of the card was offered: the time of its Events line, else of the card. */
function offerTimes(message: OfferCard): Map<string, number> {
	const events = (message.flags?.[SYSTEM_ID] as { events?: unknown } | undefined)?.events;
	const times = new Map<string, number>();
	for (const event of Array.isArray(events) ? (events as OfferEvent[]) : []) {
		const nodeId = event.action?.kind === 'movementOffer' ? event.action.node?.id : undefined;
		if (nodeId) times.set(nodeId, Number(event.at) || 0);
	}
	return times;
}

/**
 * The newest open offer to each token, by when it was offered. On a tie the later card wins. On
 * one card the first move wins, but of one move the later offer, as each failed save makes one.
 */
function armedOffersByToken(messages: readonly OfferCard[]): Map<string, ArmedMovementOffer> {
	const armed = new Map<string, ArmedMovementOffer & { at: number }>();
	for (const message of messages) {
		if (!message?.id) continue;
		const times = offerTimes(message);
		for (const offer of message.system?.movementOffers ?? []) {
			if (offer.state !== 'open' || offer.conditional || !(offer.spaces > 0)) continue;
			const at = times.get(offer.nodeId) ?? (Number(message.timestamp) || 0);
			const current = armed.get(offer.tokenUuid);
			const newer =
				!current ||
				at > current.at ||
				(at === current.at &&
					(current.messageId !== message.id || current.nodeId === offer.nodeId));
			if (newer) armed.set(offer.tokenUuid, { ...offer, messageId: message.id, at });
		}
	}
	return new Map([...armed].map(([token, { at: _, ...offer }]) => [token, offer]));
}

/** Drops the carried offers read from the chat log, so the next lookup reads it again. */
export function forgetArmedMovementOffers(): void {
	armedOffers = null;
}

/**
 * The Movement Offer a token carries, or null when it carries none: the newest
 * open offer to it with any distance, so a second push supersedes an unsettled
 * first one. A conditional offer is never carried. Null whenever Movement
 * Offers are off. The chat log is read once until a chat message changes.
 */
export function findArmedMovementOffer(
	tokenUuid: string,
	deps: { messages?: readonly OfferCard[]; enabled?: boolean } = {},
): ArmedMovementOffer | null {
	const enabled = deps.enabled ?? isMovementOffersAutomationEnabled();
	if (!enabled || !tokenUuid) return null;

	const armed = deps.messages
		? armedOffersByToken(deps.messages)
		: (armedOffers ??= armedOffersByToken(everyCard<OfferCard>()));
	const offer = armed.get(tokenUuid);
	return offer ? { ...offer } : null;
}

export interface MovementOfferSettlement {
	/** The Movement was made under the offer, rather than the mover going their own way. */
	taken: boolean;
	spaces: number;
	stopped: boolean;
	userId: string | null;
}

/**
 * The card's offers after a Movement settled one of them, or null when that
 * offer is missing or already settled. A taken offer keeps the spaces covered,
 * never more than it offered: what the extra spaces mean is the table's call.
 * A teleport keeps all of its spaces, so the card can say how far past the
 * range it went.
 */
export function settleMovementOffer(
	offers: readonly MovementOffer[],
	offerId: string,
	settlement: MovementOfferSettlement,
): MovementOffer[] | null {
	const offer = offers.find((candidate) => candidate.id === offerId);
	if (!offer || offer.state !== 'open' || offer.conditional) return null;

	const { taken } = settlement;
	const settled: MovementOffer = {
		...offer,
		state: taken ? 'taken' : 'unused',
		usedBy: settlement.userId,
		movedSpaces: !taken
			? null
			: offer.kind === 'teleport'
				? settlement.spaces
				: Math.min(settlement.spaces, offer.spaces),
		stopped: taken && settlement.stopped,
	};
	return offers.map((candidate) => (candidate.id === offerId ? settled : candidate));
}

/** Moves every open offer a token could carry that `applies` keeps to `state`. */
function closeOpenMovementOffers(
	offers: readonly MovementOffer[],
	state: 'lapsed' | 'untracked',
	applies: (offer: MovementOffer) => boolean,
): MovementOffer[] | null {
	const closes = (offer: MovementOffer) =>
		offer.state === 'open' && !offer.conditional && offer.spaces > 0 && applies(offer);
	if (!offers.some(closes)) return null;
	return offers.map((offer) => (closes(offer) ? { ...offer, state } : offer));
}

/**
 * The card's offers once a combat turn ends: every open offer that `applies`
 * keeps lapses, because each granted move in the books happens inside the
 * effect that grants it. Null when there is nothing to write.
 */
export function lapseMovementOffers(
	offers: readonly MovementOffer[],
	applies: (offer: MovementOffer) => boolean = () => true,
): MovementOffer[] | null {
	return closeOpenMovementOffers(offers, 'lapsed', applies);
}

/**
 * The card's offers once a toggle that gates them changes: every open offer is
 * untracked, so no drag settles it and the card only states the move. Null when
 * there is nothing to write.
 */
export function untrackMovementOffers(offers: readonly MovementOffer[]): MovementOffer[] | null {
	return closeOpenMovementOffers(offers, 'untracked', () => true);
}

/** What the card reports for one offer. */
export interface MovementOfferOutcome {
	state: MovementOfferState;
	offered: number;
	moved: number | null;
	/**
	 * Spaces cut off a taken offer. A Free Move counts only a path that was cut
	 * short. A push counts any shortfall, because a creature that halts it
	 * leaves no trace on the path: why it fell short is the table's call.
	 */
	shortfall: number;
	/** A push that fell short: the book deals damage per space shortened. */
	damageOwed: boolean;
}

export function movementOfferOutcome(offer: MovementOffer): MovementOfferOutcome {
	const moved = offer.state === 'taken' ? (offer.movedSpaces ?? 0) : null;
	const counts = moved !== null && (offer.kind === 'forced' || offer.stopped);
	const shortfall = counts ? Math.max(0, offer.spaces - moved) : 0;
	return {
		state: offer.state,
		offered: offer.spaces,
		moved,
		shortfall,
		damageOwed: offer.kind === 'forced' && shortfall > 0,
	};
}

interface OfferEvent {
	action?: { kind: string; offers?: MovementOffer[]; node?: { id?: string } };
	at?: number;
}

/**
 * The card's offers with the offers of its Events lines, which the card must store so the tokens
 * carry them. Null when every one is already there.
 */
export function withEventOffers(
	offers: readonly MovementOffer[],
	events: readonly OfferEvent[],
): MovementOffer[] | null {
	const ids = new Set(offers.map((offer) => offer.id));
	const missing = events
		.flatMap((event) => (event.action?.kind === 'movementOffer' ? (event.action.offers ?? []) : []))
		.filter((offer) => !ids.has(offer.id));
	return missing.length > 0 ? [...offers, ...missing] : null;
}
