import type { MeasurableTokenDocument, TokenPosition } from '#types/movement.js';
import { areAllies } from '../movement/alliesWithin.js';
import { spacesBetween } from '../movement/spacesBetween.js';
import { stopPosition } from '../movement/stopPosition.js';
import { isOut } from './isOut.js';

export interface SceneToken {
	id?: string | null;
	hidden?: boolean;
	_source?: Partial<TokenPosition>;
	actor?: { uuid?: string; statuses?: Set<string> } | null;
	combatant?: { isDefeated?: boolean } | null;
	parent?: { tokens?: Iterable<SceneToken> } | null;
}

/**
 * Whether a creature is Distracted for the owner because an ally of the owner, other than the
 * owner, is adjacent to it. A hidden or defeated ally does not count.
 */
export function isDistractedByAdjacency(owner: SceneToken, creature: SceneToken): boolean {
	return [...(creature.parent?.tokens ?? [])].some(
		(token) =>
			token.id !== creature.id &&
			token.id !== owner.id &&
			!!token.actor &&
			token.actor.uuid !== owner.actor?.uuid &&
			token.actor.uuid !== creature.actor?.uuid &&
			!token.hidden &&
			!isOut(token.actor, token.combatant?.isDefeated) &&
			areAllies(owner as unknown as TokenDocument, token as unknown as TokenDocument) &&
			spacesBetween(
				creature as unknown as MeasurableTokenDocument,
				token as unknown as MeasurableTokenDocument,
				{ a: stopPosition(creature), b: stopPosition(token) },
				1,
			) <= 1,
	);
}
