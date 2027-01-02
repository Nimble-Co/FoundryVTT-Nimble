import { activeSummonsOf } from './activeSummons.js';

interface SummonerCandidate {
	getFlag?(scope: string, key: string): unknown;
}

/**
 * The hero who summoned the creature on this token.
 *
 * The cast record lives on the summoner. A token carries no back-pointer, so the summoner is
 * whoever's active casts include this token. Two heroes claiming the same token is bad data, and
 * neither is returned: the damage must not guess which level to use.
 */
export default function summonerOfToken<T extends SummonerCandidate>(
	tokenId: string,
	actors: Iterable<T>,
): T | null {
	if (!tokenId) return null;

	let found: T | null = null;
	for (const actor of actors) {
		const summoned = activeSummonsOf(actor).some((summon) => summon.tokenIds.includes(tokenId));
		if (!summoned) continue;
		if (found) return null;
		found = actor;
	}
	return found;
}
