import { SYSTEM_ID } from '#system';
import type { CardEvent, LineChoice } from '#types/cardEvent.d.ts';
import type { MovementOffer } from '#types/movement.js';
import { askActiveGm } from '#utils/askActiveGm.js';
import { cardEventsOf, replaceCardEvent } from '#utils/chat/cardEvents.js';
import { cardOf } from '#utils/chat/inlineUses.js';
import type { LineCard } from '#utils/chat/lineClick.js';
import { lapseMovementOffers } from '#utils/movement/movementOffers.js';
import { queueMovementOfferWrite } from '#utils/movement/queueMovementOfferWrite.js';

const QUERY_NAME = `${SYSTEM_ID}.closeChoice`;

interface ChoiceCard extends LineCard {
	timestamp?: number | null;
	system?: { movementOffers?: MovementOffer[] };
	update?(changes: object): Promise<unknown>;
}

interface CloseRequest {
	messageId: string;
	keepEventId: string;
	choice: LineChoice;
}

function choiceOf(event: CardEvent): LineChoice | undefined {
	const action = event.action;
	if (action?.kind === 'freeUse' || action?.kind === 'movementOffer') return action.choice;
	return undefined;
}

/** A free use that waits for its click, or a move that no Movement took. */
function isOpen(event: CardEvent, offers: readonly MovementOffer[]): boolean {
	const action = event.action;
	if (action?.kind === 'freeUse') return action.state === 'waiting';
	if (action?.kind !== 'movementOffer') return false;
	return !offers.some((offer) => offer.nodeId === action.node.id && offer.state === 'taken');
}

async function closeHere(card: ChoiceCard, keepEventId: string, choice: LineChoice) {
	const offers = card.system?.movementOffers ?? [];
	const others = cardEventsOf(card as never).filter((event) => {
		const other = choiceOf(event);
		if (event.id === keepEventId || !other) return false;
		return other.name === choice.name && other.holderUuid === choice.holderUuid;
	});
	const closing = others.filter((event) => isOpen(event, offers));
	for (const event of closing) await replaceCardEvent(card as never, event.id, null);
	const nodes = new Set(
		closing.flatMap((event) =>
			event.action?.kind === 'movementOffer' ? [event.action.node.id] : [],
		),
	);
	if (nodes.size < 1) return true;
	await queueMovementOfferWrite(async () => {
		const current = card.system?.movementOffers ?? [];
		const lapsed = lapseMovementOffers(current, (offer) => nodes.has(offer.nodeId));
		if (lapsed) await card.update?.({ system: { movementOffers: lapsed } });
	});
	return true;
}

/**
 * One line of a Choose one name was used: the other open lines of that name and creature on the
 * card go away, with the moves they offered. The active GM writes the card; another client asks it.
 */
export async function closeChoice(
	card: ChoiceCard,
	keepEventId: string,
	choice: LineChoice,
): Promise<boolean> {
	if (!card.id) return false;
	if (game.user?.isActiveGM) return closeHere(card, keepEventId, choice);
	const request: CloseRequest = { messageId: card.id, keepEventId, choice };
	return (await askActiveGm(QUERY_NAME, request)) === true;
}

export function registerCloseChoiceQuery(): void {
	Hooks.once('init', () => {
		const queries = CONFIG.queries as unknown as Record<string, (data: never) => Promise<unknown>>;
		queries[QUERY_NAME] = async (data: CloseRequest) => {
			const card = cardOf(data.messageId) as unknown as ChoiceCard | undefined;
			if (!card?.id) return false;
			return closeHere(card, data.keepEventId, data.choice);
		};
	});
}
