import type { EffectNode } from '#types/effectTree.js';
import type { UseParts } from './inlineUseState.js';

/** Who is to click a step: the GM, or these players. */
export interface Clickers {
	gm: boolean;
	userIds: string[];
}

export interface ClickerLookup {
	/** The players who own a target of the card. */
	targetPlayers(card: unknown): string[];
	/** The player who used the item: the author of the use, when not a GM. Only they can click its steps. */
	usePlayers(card: unknown): string[];
}

/** A step on a target goes to the owners of the targets; a step on the user to the player of the use. */
function goesToTargetOwners(node: EffectNode): boolean {
	switch (node.type) {
		case 'damage':
		case 'damageOutcome':
		case 'savingThrow':
			return true;
		case 'applyEffect':
		case 'wound':
		case 'endConditions':
		case 'move':
		case 'healing':
			return node.recipient !== 'self';
		default:
			return false;
	}
}

/** The owner of the creature a step changes clicks it: the GM for a creature that no player owns. */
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
		return author?.id && !author.isGM ? [author.id] : [];
	},
};

function partKey(clickers: Clickers): string {
	return clickers.gm ? 'gm' : [...clickers.userIds].sort().join(',');
}

/** The parts of a use: its steps grouped by who clicks them. The area is the player's of the use. */
export function useParts(card: unknown, lookup: ClickerLookup = foundryClickers): UseParts {
	const players = lookup.usePlayers(card);
	return {
		partOf: (node) => partKey(clickersOf(node, card, lookup)),
		areaPart: partKey(
			players.length > 0 ? { gm: false, userIds: players } : { gm: true, userIds: [] },
		),
	};
}
