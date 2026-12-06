import type { FreeUseHost } from '#types/cardEvent.d.ts';
import { cardOf } from '#utils/chat/inlineUses.js';

interface CausingCard {
	speaker?: unknown;
	system?: { targets?: readonly string[] } | null;
}

/**
 * The targets of a free use that a trigger set off, not the user: the targets of the card of the
 * same creature that set it off, as the use goes on from that use. None for a card of another
 * creature.
 */
export function causingCardTargets(
	free: { host?: FreeUseHost; aimed?: boolean } | null | undefined,
	actor: { uuid?: string | null } | null | undefined,
): string[] {
	const host = free?.host;
	if (!host || free.aimed || !('cardId' in host) || !actor?.uuid) return [];
	const card = cardOf<CausingCard>(host.cardId);
	if (!card) return [];
	const speaker = ChatMessage.getSpeakerActor(card.speaker as never) as { uuid?: string } | null;
	if (speaker?.uuid !== actor.uuid) return [];
	return [...(card.system?.targets ?? [])];
}
