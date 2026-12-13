import { SYSTEM_ID } from '#system';

interface FlagHolder {
	getFlag?(scope: string, key: string): unknown;
}

interface TokenLike {
	actorLink?: boolean;
	_source?: { delta?: { flags?: Record<string, Record<string, unknown> | undefined> } | null };
	actor?: unknown;
}

/** The actors whose system flag `flag` names this combat: world actors, and unlinked tokens on any scene. */
export function combatFlagHolders(flag: string, combatId: string): unknown[] {
	const holders = new Set<unknown>();
	for (const actor of (game.actors?.contents ?? []) as unknown as FlagHolder[]) {
		if (actor.getFlag?.(SYSTEM_ID, flag) === combatId) holders.add(actor);
	}
	for (const scene of game.scenes?.contents ?? []) {
		for (const token of scene.tokens.contents as unknown as TokenLike[]) {
			if (token.actorLink) continue;
			if (token._source?.delta?.flags?.[SYSTEM_ID]?.[flag] === combatId && token.actor)
				holders.add(token.actor);
		}
	}
	return [...holders];
}
