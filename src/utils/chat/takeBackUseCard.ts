import { cardEventsOf, replaceCardEvent } from './cardEvents.js';
import { hostOfInlineUse, isInlineUse } from './inlineUses.js';

interface UseCard {
	id?: string | null;
	delete(): Promise<unknown>;
	canUserModify?(user: unknown, action: string): boolean;
}

/**
 * Takes the card of a use that was taken back off the chat, so it shows no use that did not
 * happen: an Inline Use with the line that heads it, or the use's own card.
 */
export async function takeBackUseCard(card: UseCard | null | undefined): Promise<void> {
	if (!card?.id) return;
	if (!isInlineUse(card)) {
		if (card.canUserModify?.(game.user, 'delete')) await card.delete();
		return;
	}
	const host = hostOfInlineUse(card) as Parameters<typeof cardEventsOf>[0] | null;
	if (host) {
		for (const line of cardEventsOf(host).filter((event) => event.useId === card.id)) {
			await replaceCardEvent(host as never, line.id, null);
		}
	}
	await card.delete();
}
