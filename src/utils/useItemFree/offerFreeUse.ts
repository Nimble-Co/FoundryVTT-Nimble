import type {
	CardEvent,
	CardEventText,
	FreeUseAction,
	FreeUseHost,
	LineChoice,
	SpellSchoolFilter,
	SpellTierRange,
} from '#types/cardEvent.d.ts';
import type { UseItemRef } from '#types/effectTree.d.ts';
import { cardEventId } from '#utils/chat/activationEvents.js';
import { addCardEvents, addMomentEvents } from '#utils/chat/cardEvents.js';
import { cardOf } from '#utils/chat/inlineUses.js';
import { spellTiersText } from './spellsInTiers.js';

const WORDS = 'NIMBLE.chat.freeUse';

/** A free use that waits for the player: the line and its button. */
export interface FreeUseOffer {
	holder: { uuid: string; name: string };
	/** The items the player can use. With more than one, the player chooses. */
	items: UseItemRef[];
	/** In place of `items`: a spell the player chooses in these tiers. */
	spellTiers?: SpellTierRange;
	/** With `spellTiers`: only spells of these schools. */
	spellSchools?: SpellSchoolFilter;
	free: FreeUseAction['free'];
	/** The use starts with the roll mode of the attack on the card. */
	sameRollMode?: boolean;
	choice?: LineChoice;
	/** The click leaves out the item that gave the holder's current Form. */
	notCurrentForm?: boolean;
	/** A spell in `items` that the holder does not have is cast from a copy. */
	copyIfNotOwned?: boolean;
	/** The text of the line. Empty: it names the items. */
	text: string;
	/** The image of the line when it has more than one item. */
	img: string | null;
}

function lineText({ text, items, spellTiers, free }: FreeUseOffer): CardEventText {
	if (text) return { key: `${WORDS}.text`, data: { text } };
	const [one, several, cantrip, spell] = free.reaction
		? ['reactionOne', 'reactionSeveral', 'reactionCantrip', 'reactionSpell']
		: ['one', 'several', 'cantrip', 'spell'];
	if (spellTiers?.highest === 0) return { key: `${WORDS}.${cantrip}` };
	if (spellTiers) return { key: `${WORDS}.${spell}`, data: { tiers: spellTiersText(spellTiers) } };
	if (items.length === 1) return { key: `${WORDS}.${one}`, data: { item: items[0].name } };
	return { key: `${WORDS}.${several}`, data: { items: items.map((item) => item.name).join(', ') } };
}

/** The line of a free use, with its button. */
export function freeUseLine(offer: FreeUseOffer, at = Date.now()): CardEvent {
	const img = offer.items.length === 1 ? offer.items[0].img : offer.img;
	const action: FreeUseAction = {
		kind: 'freeUse',
		holderUuid: offer.holder.uuid,
		holderName: offer.holder.name,
		items: offer.items,
		...(offer.spellTiers ? { spellTiers: offer.spellTiers } : {}),
		...(offer.spellSchools ? { spellSchools: offer.spellSchools } : {}),
		free: offer.free,
		...(offer.sameRollMode ? { sameRollMode: true } : {}),
		...(offer.choice ? { choice: offer.choice } : {}),
		...(offer.notCurrentForm ? { notCurrentForm: true } : {}),
		...(offer.copyIfNotOwned ? { copyIfNotOwned: true } : {}),
		state: 'waiting',
	};
	return {
		id: cardEventId('freeUse'),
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
	const event = freeUseLine(offer);
	if ('moment' in host) return addMomentEvents(host.moment, [event]);
	if (!('cardId' in host)) return false;
	const card = cardOf(host.cardId);
	return card ? addCardEvents(card as never, [event]) : false;
}
