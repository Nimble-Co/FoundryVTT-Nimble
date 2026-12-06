import type { EffectNode } from '#types/effectTree.js';
import { cardUser } from './applyEffectFromCard.js';

/** Who is to click a step: the GM, or these players. */
export interface Clickers {
	gm: boolean;
	userIds: string[];
}

export interface ClickerLookup {
	/** The players who own a target of the card. */
	targetPlayers(card: unknown): string[];
	/** The player who used the item: the author, or else the players who own its creature. */
	usePlayers(card: unknown): string[];
}

/** Damage and saves go to the owners of the targets; every other step to the player of the use. */
function goesToTargetOwners(node: EffectNode): boolean {
	return node.type === 'damage' || node.type === 'damageOutcome' || node.type === 'savingThrow';
}

/** The GM is to click a step only when no player can. */
export function clickersOf(node: EffectNode, card: unknown, lookup: ClickerLookup): Clickers {
	const players = goesToTargetOwners(node) ? lookup.targetPlayers(card) : lookup.usePlayers(card);
	return players.length > 0 ? { gm: false, userIds: players } : { gm: true, userIds: [] };
}

export function isViewersStep(
	clickers: Clickers,
	viewer: { id?: string; isGM?: boolean },
): boolean {
	return viewer.isGM ? clickers.gm : !!viewer.id && clickers.userIds.includes(viewer.id);
}

interface OwnedDoc {
	testUserPermission?(user: unknown, level: string): boolean;
}

const playersOwning = (actor: OwnedDoc | null | undefined): string[] =>
	actor?.testUserPermission
		? (
				game.users?.filter(
					(user) => !user.isGM && actor.testUserPermission?.(user, 'OWNER') === true,
				) ?? []
			).map((user) => user.id as string)
		: [];

export const foundryClickers: ClickerLookup = {
	targetPlayers(card) {
		const uuids = (card as { system?: { targets?: string[] } }).system?.targets ?? [];
		const ids = uuids.flatMap((uuid) => {
			const token = fromUuidSync(uuid as never, { strict: false }) as { actor?: OwnedDoc } | null;
			return playersOwning(token?.actor);
		});
		return [...new Set(ids)];
	},
	usePlayers(card) {
		const author = (card as { author?: { id?: string; isGM?: boolean } | null }).author;
		if (author?.id && !author.isGM) return [author.id];
		return playersOwning(cardUser(card as never) as OwnedDoc | null);
	},
};
