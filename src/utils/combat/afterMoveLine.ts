import type { MeasurableTokenDocument, OfferCard } from '#types/movement.js';
import type { AfterMoveCheck } from '../../models/rules/grantActivation.js';
import { readToggledEffects } from '../actor/toggledEffects.js';
import localize from '../localize.js';
import { areAllies } from '../movement/alliesWithin.js';
import { relationOf } from '../movement/matchMovementTrigger.js';
import { speakerTokenUuid } from '../movement/movementOffers.js';
import { spacesBetween } from '../movement/spacesBetween.js';
import { stopPosition } from '../movement/stopPosition.js';
import { flattenEffectsTree } from '../treeManipulation/flattenEffectsTree.js';
import { isDistractedByAdjacency, type SceneToken } from './isDistractedByAdjacency.js';
import { isOut } from './isOut.js';

const WARNINGS = 'NIMBLE.chat.grantedActionOffers.afterMoveWarnings';

export interface AfterMoveLineCheck {
	afterMoveCheck: AfterMoveCheck;
	afterMoveFlagKey: string;
	afterMoveMinEnemies: number;
	afterMoveStatus: string;
}

/**
 * Whether a line that waits for the user's move shows: once each move of the card to its speaker
 * has ended, made or not. A move whose turn ended first keeps it hidden. With nothing to track the
 * move, the line shows at once.
 */
export function afterMoveLineShown(card: OfferCard, tracking: boolean): boolean {
	if (!tracking) return true;
	const speaker = speakerTokenUuid(card);
	const moves = new Set(
		flattenEffectsTree(card.system?.activation?.effects ?? [])
			.filter((node) => node.type === 'move')
			.map((node) => node.id),
	);
	return !(card.system?.movementOffers ?? []).some(
		(offer) =>
			offer.kind !== 'teleport' &&
			moves.has(offer.nodeId) &&
			offer.tokenUuid === speaker &&
			offer.spaces > 0 &&
			(offer.state === 'open' || offer.state === 'lapsed'),
	);
}

interface CheckedToken extends SceneToken {
	actor?: (SceneToken['actor'] & { getFlag?: (scope: string, key: string) => unknown }) | null;
}

function adjacentTokens(mover: CheckedToken): SceneToken[] {
	return [...(mover.parent?.tokens ?? [])].filter(
		(token) =>
			token !== mover &&
			(token.id == null || token.id !== mover.id) &&
			!token.hidden &&
			!!token.actor &&
			spacesBetween(
				mover as unknown as MeasurableTokenDocument,
				token as unknown as MeasurableTokenDocument,
				{ a: stopPosition(mover), b: stopPosition(token) },
				1,
			) <= 1,
	);
}

function markedUuids(mover: CheckedToken, flagKey: string): Set<string> {
	const actor = mover.actor;
	if (!actor?.getFlag) return new Set();
	const entries = readToggledEffects(actor as { getFlag: typeof actor.getFlag & {} })[flagKey];
	return new Set((Array.isArray(entries) ? entries : []).map((entry) => entry.actorUuid));
}

/**
 * Whether a creature next to the mover has the condition, or is Distracted because an ally of the
 * mover is next to it. A defeated creature or an ally of the mover passes only with the condition
 * itself: a stop next to two allies side by side must still warn.
 */
function hasCondition(mover: CheckedToken, token: SceneToken, status: string): boolean {
	if (!token.actor) return false;
	if (token.actor.statuses?.has(status)) return true;
	return (
		status === 'distracted' &&
		!isOut(token.actor, token.combatant?.isDefeated) &&
		!areAllies(mover as unknown as TokenDocument, token as unknown as TokenDocument) &&
		isDistractedByAdjacency(mover, token)
	);
}

function conditionName(statusId: string): string {
	const key = (CONFIG.NIMBLE?.conditions as Record<string, string> | undefined)?.[statusId];
	return key ? localize(key) : statusId;
}

/**
 * The warning a line shows when its check fails where the mover stopped, or null when the check
 * passes, the line has none, or there is no token to check from.
 */
export function afterMoveWarning(
	line: AfterMoveLineCheck,
	mover: CheckedToken | null,
	name: string,
): string | null {
	if (!mover || line.afterMoveCheck === 'none') return null;
	const adjacent = adjacentTokens(mover);
	switch (line.afterMoveCheck) {
		case 'adjacentToMarked': {
			const mark = line.afterMoveFlagKey.trim();
			if (!mark) return null;
			const marked = markedUuids(mover, mark);
			const found = adjacent.some((token) => marked.has(token.actor?.uuid ?? ''));
			return found ? null : localize(`${WARNINGS}.adjacentToMarked`, { name, mark });
		}
		case 'adjacentEnemies': {
			const count = adjacent.filter(
				(token) =>
					relationOf(mover as unknown as TokenDocument, token as unknown as TokenDocument) ===
					'enemy',
			).length;
			const min = line.afterMoveMinEnemies;
			return count >= min
				? null
				: localize(`${WARNINGS}.adjacentEnemies`, { name, count: String(count), min: String(min) });
		}
		case 'adjacentToCondition': {
			const status = line.afterMoveStatus;
			if (!status) return null;
			const found = adjacent.some((token) => hasCondition(mover, token, status));
			return found
				? null
				: localize(`${WARNINGS}.adjacentToCondition`, { name, condition: conditionName(status) });
		}
		default:
			return null;
	}
}
