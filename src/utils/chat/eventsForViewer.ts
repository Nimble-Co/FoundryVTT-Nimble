import type { CardEvent } from '#types/cardEvent.d.ts';
import { cardOf } from './inlineUses.js';

export interface EventViewer {
	isGM: boolean;
	/** Whether the viewer owns the creature (an actor or token uuid). */
	owns(uuid: string): boolean;
}

/** The creature that made an Inline Use. */
export type UseActor = (useId: string) => string | null;

/** The creatures a line is about: from its action, the creature of the use it heads, and `about`. */
function lineCreatureUuids(event: CardEvent, useActor: UseActor): string[] {
	const uuids: string[] = [];
	const action = event.action as Record<string, unknown> | undefined;
	if (action?.kind === 'movementOffer') {
		for (const offer of (action.offers as { tokenUuid?: string }[] | undefined) ?? []) {
			if (offer.tokenUuid) uuids.push(offer.tokenUuid);
		}
	}
	const row = action?.row as { holderUuid?: string } | undefined;
	if (row?.holderUuid) uuids.push(row.holderUuid);
	for (const key of ['holderUuid', 'actorUuid'] as const) {
		const uuid = action?.[key];
		if (typeof uuid === 'string' && uuid) uuids.push(uuid);
	}
	const user = event.useId ? useActor(event.useId) : null;
	if (user) uuids.push(user);
	uuids.push(...(event.about ?? []));
	return uuids;
}

/** The lines a viewer sees: a GM sees all, a player only the lines about a creature they own. */
export function eventsForViewer(
	events: readonly CardEvent[],
	viewer: EventViewer,
	useActor: UseActor,
): CardEvent[] {
	if (viewer.isGM) return [...events];
	return events.filter((event) => lineCreatureUuids(event, useActor).some(viewer.owns));
}

/** The current user as a viewer of lines, with the owner test of the line buttons. */
export function currentViewer(): EventViewer {
	return {
		isGM: game.user?.isGM === true,
		owns: (uuid) => {
			const found = fromUuidSync(uuid as never, { strict: false }) as {
				actor?: { isOwner?: boolean } | null;
				isOwner?: boolean;
			} | null;
			const creature = found && 'actor' in found ? found.actor : found;
			return creature?.isOwner === true;
		},
	};
}

/** The creature of an Inline Use: the speaker of its card. */
export const inlineUseActor: UseActor = (useId) => {
	const speaker = (cardOf(useId) as { speaker?: unknown } | undefined)?.speaker;
	if (!speaker) return null;
	const actor = ChatMessage.getSpeakerActor(speaker as never) as { uuid?: string } | null;
	return actor?.uuid ?? null;
};
