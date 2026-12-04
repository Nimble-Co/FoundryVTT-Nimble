import { SYSTEM_ID } from '#system';
import type { CardEvent } from '#types/cardEvent.d.ts';
import type { MovementOffer, MovementRecord } from '#types/movement.js';
import { everyCard } from '#utils/chat/inlineUses.js';
import { isMovementOffersAutomationEnabled } from '../../settings/automationSettings.js';
import { getPrimaryActiveGmId } from '../getPrimaryActiveGmId.js';
import { closeChoice } from '../useItemFree/closeChoice.js';
import { movementOfferMeasure } from './movementOfferMeasure.js';
import { settleMovementOffer } from './movementOffers.js';
import { queueMovementOfferWrite } from './queueMovementOfferWrite.js';

interface OfferBearingMessage {
	id?: string | null;
	flags?: Record<string, unknown>;
	system?: { movementOffers?: MovementOffer[] };
	update?: (changes: Record<string, unknown>) => Promise<unknown>;
}

/**
 * Records on the cards what came of the Movement Offers to a token, once it
 * has finished moving. An offer lasts until the token's next Movement, so that
 * Movement settles every open offer to it: a drag made under an offer names it,
 * and takes it; every other offer is left unused, so an older one cannot label
 * a later Movement. A conditional offer is never settled. A taken offer keeps
 * the spaces in the measure its ruler showed.
 *
 * A teleport is not Movement: it settles only teleport offers, and only when a
 * drag made it under one. A Free Move or a push waits on after it, and a
 * teleport that no drag made, such as an Undo, settles nothing.
 *
 * Runs on the primary active GM, the only client that may write the cards.
 * Writes are queued, and each reads its card when its turn comes.
 */
export function resolveArmedMovementOffer(record: MovementRecord): Promise<void> {
	return queueMovementOfferWrite(() => settleOffersTo(record));
}

async function settleOffersTo(record: MovementRecord): Promise<void> {
	const teleported = record.kind === 'teleport';
	if (teleported && !record.offer) return;
	if (!game.user?.isGM || (game.user.id ?? null) !== getPrimaryActiveGmId()) return;
	if (!record.offer && !isMovementOffersAutomationEnabled()) return;

	const tokenUuid = record.token?.uuid;
	if (!tokenUuid) return;

	const named = record.offer;
	const messages = everyCard<OfferBearingMessage>();
	for (const message of messages) {
		const current = message.system?.movementOffers ?? [];
		let offers = current;
		for (const offer of current) {
			if (offer.tokenUuid !== tokenUuid || offer.spaces <= 0) continue;
			if (teleported && offer.kind !== 'teleport') continue;
			const taken = !!named && named.messageId === message.id && named.offerId === offer.id;
			offers =
				settleMovementOffer(offers, offer.id, {
					taken,
					spaces: settledSpaces(offer, record),
					stopped: !teleported && record.stopped,
					userId: record.user?.id ?? null,
				}) ?? offers;
		}
		if (offers !== current && message.update) {
			await message.update({ system: { movementOffers: offers } });
			closeChoicesOfTaken(message, current, offers);
		}
	}
}

/**
 * A move with a Choose one name was used: the other choices of that name on the card go away. It
 * writes after this queue, so it is not awaited here.
 */
function closeChoicesOfTaken(
	message: OfferBearingMessage,
	before: readonly MovementOffer[],
	after: readonly MovementOffer[],
) {
	const takenBefore = new Set(
		before.filter((each) => each.state === 'taken').map((each) => each.id),
	);
	const taken = new Set(
		after
			.filter((each) => each.state === 'taken' && !takenBefore.has(each.id))
			.map((each) => each.nodeId),
	);
	const events = (message.flags?.[SYSTEM_ID] as { events?: CardEvent[] } | undefined)?.events ?? [];
	for (const event of events) {
		const action = event.action;
		if (action?.kind !== 'movementOffer' || !action.choice || !taken.has(action.node.id)) continue;
		closeChoice(message as never, event.id, action.choice).catch((error) =>
			console.error('Nimble | Could not close the other choices of a move.', error),
		);
	}
}

function settledSpaces(offer: MovementOffer, record: MovementRecord): number {
	if (offer.kind === 'teleport') return record.teleportSpaces ?? 0;
	return movementOfferMeasure(offer) === 'cost' ? record.costSpaces : record.spaces;
}
