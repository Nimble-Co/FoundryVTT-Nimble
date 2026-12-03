import type {
	CardEvent,
	CardEventText,
	FreeUseAction,
	FreeUseHost,
	LineChoice,
} from '#types/cardEvent.d.ts';
import type { UseItemRef } from '#types/effectTree.d.ts';
import { addCardEvents, addMomentEvents } from '#utils/chat/cardEvents.js';

const WORDS = 'NIMBLE.chat.freeUse';

/** A free use that waits for the player: the line and its button. */
export interface FreeUseOffer {
	holder: { uuid: string; name: string };
	/** The items the player can use. With more than one, the player chooses. */
	items: UseItemRef[];
	free: FreeUseAction['free'];
	noTempHp: boolean;
	choice?: LineChoice;
	/** The text of the line. Empty: it names the items. */
	text: string;
	/** The image of the line when it has more than one item. */
	img: string | null;
}

function lineText({ text, items }: FreeUseOffer): CardEventText {
	if (text) return { key: `${WORDS}.text`, data: { text } };
	if (items.length === 1) return { key: `${WORDS}.one`, data: { item: items[0].name } };
	return { key: `${WORDS}.several`, data: { items: items.map((item) => item.name).join(', ') } };
}

/** The line of a free use, with its button. */
export function freeUseEvent(offer: FreeUseOffer, at = Date.now()): CardEvent {
	const img = offer.items.length === 1 ? offer.items[0].img : offer.img;
	const action: FreeUseAction = {
		kind: 'freeUse',
		holderUuid: offer.holder.uuid,
		holderName: offer.holder.name,
		items: offer.items,
		free: offer.free,
		...(offer.noTempHp ? { noTempHp: true } : {}),
		...(offer.choice ? { choice: offer.choice } : {}),
		state: 'waiting',
	};
	return {
		id: `freeUse.${foundry.utils.randomID()}`,
		kind: 'freeUse',
		...(img ? { img } : { icon: 'fa-solid fa-forward' }),
		text: lineText(offer),
		cause: offer.free.reason,
		action,
		at,
	};
}

/**
 * Puts the line of a free use on the card of its event, or on the card of its moment. A player who
 * acts on it reads it: a card they cannot read sends the line to one they can. True when it was put.
 */
export async function offerFreeUse(offer: FreeUseOffer, host: FreeUseHost): Promise<boolean> {
	const event = freeUseEvent(offer);
	if ('moment' in host) return addMomentEvents(host.moment, [event]);
	if (!('cardId' in host)) return false;
	const card = game.messages?.get(host.cardId);
	return card ? addCardEvents(card as never, [event]) : false;
}
