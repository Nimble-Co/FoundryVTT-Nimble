import { SYSTEM_ID } from '#system';
import type { ScalingDelta } from '#types/spellScaling.js';
import type { SummonAtCap, SummonDisposition, SummonPresence } from './summonRules.js';

export const ACTIVE_SUMMONS_FLAG = 'activeSummons';

export type UseUnit = 'heal' | 'attack' | 'use';

export interface OptionUses {
	unit?: UseUnit;
	remaining: number;
	max: number;
}

export interface SummonPool extends OptionUses {
	identifier: string;
	dismissWhenEmpty: boolean;
}

/** One cast that brought creatures into play. Each cast is tracked on its own. */
export interface ActiveSummon {
	/** unique to this cast, so two casts of the same spell never merge */
	id: string;
	/** the Summon rule this cast came from */
	summonIdentifier: string;
	/** the item that was used */
	sourceUuid: string;
	sourceName: string;
	creatureUuid: string;
	/** how this creature exists on the map, recorded at the cast so a later rule change cannot
	 * strand a summon that was placed under the old one */
	presence: SummonPresence | null;
	/** how many creatures this cast brought in, which is the token count when it placed any */
	count: number;
	/** Spaces still owed by a cast. These reserve capacity but cannot act yet. */
	pendingPlacement?: {
		messageId?: string;
		stepId?: string;
		origin?: {
			sceneId: string;
			x: number;
			y: number;
			range: number | null;
			adjacentTo?: { name: string; width: number; height: number };
		};
		extraDice?: number;
		disposition: SummonDisposition | null;
		remaining: number;
	};
	sceneId: string;
	tokenIds: string[];
	/** world actors created for this cast, so ending it can delete them with the tokens */
	actorIds?: string[];
	/** the effect whose ending ends this cast, when the feature states an ending */
	lifetimeEffectId: string | null;
	death?: { uuid: string; count: number; range: number | null };
	command?: Pick<
		import('./summonRules.js').SummonRules,
		'commandMode' | 'commandCost' | 'commandsPerTurn' | 'controlInCombat' | 'turnTiming'
	>;
	usePools?: SummonPool[];
	endConditions?: import('./summonRules.js').SummonRules['endConditions'];
	appliedDeltas?: ScalingDelta[];
	upcastSteps?: number;
	manaSpent?: number;
	/** world time at the cast, so the oldest cast can be found again */
	castAt: number;
}

interface FlagHolder {
	getFlag?(scope: string, key: string): unknown;
}

function isActiveSummon(entry: unknown): entry is ActiveSummon {
	if (!entry || typeof entry !== 'object') return false;
	const summon = entry as ActiveSummon;
	return (
		typeof summon.id === 'string' &&
		typeof summon.summonIdentifier === 'string' &&
		Array.isArray(summon.tokenIds)
	);
}

/** The casts a creature currently has in play. */
export function activeSummonsOf(actor: FlagHolder | null | undefined): ActiveSummon[] {
	const stored = actor?.getFlag?.(SYSTEM_ID, ACTIVE_SUMMONS_FLAG);
	return Array.isArray(stored) ? stored.filter(isActiveSummon) : [];
}

/** How many creatures one Summon rule currently has out, counted in creatures rather than casts. */
export function countOfSummon(summons: readonly ActiveSummon[], identifier: string): number {
	return summons
		.filter((summon) => summon.summonIdentifier === identifier)
		.reduce((total, summon) => total + summon.count, 0);
}

export type CapDecision =
	| { kind: 'place'; replace: ActiveSummon[] }
	| { kind: 'blocked'; overBy: number }
	| { kind: 'ask'; overBy: number; replace: ActiveSummon[] };

/**
 * What a new summon does when it would take the creature over its cap.
 *
 * No cap is not the same as a cap of zero: a feature that never says how many you may have lets
 * you have as many as you like, which is the common case because most published summons say
 * nothing at all.
 */
export function decideAtCap(
	summons: readonly ActiveSummon[],
	identifier: string,
	adding: number,
	max: number | null,
	atCap: SummonAtCap,
): CapDecision {
	if (max === null) return { kind: 'place', replace: [] };

	const matching = summons.filter((cast) => cast.summonIdentifier === identifier);
	const current = matching.reduce(
		(total, cast) => total + cast.count + (cast.pendingPlacement?.remaining ?? 0),
		0,
	);
	const overBy = current + adding - max;
	if (overBy <= 0) return { kind: 'place', replace: [] };

	if (atCap === 'block') return { kind: 'blocked', overBy };

	const oldestFirst = matching.toSorted((left, right) => left.castAt - right.castAt);

	const replace: ActiveSummon[] = [];
	let freed = 0;
	for (const summon of oldestFirst) {
		if (freed >= overBy) break;
		replace.push(summon);
		freed += summon.count + (summon.pendingPlacement?.remaining ?? 0);
	}

	if (atCap === 'replaceOldest') return { kind: 'place', replace };
	return { kind: 'ask', overBy, replace };
}

/** The casts left after one ends. */
export function withoutSummon(summons: readonly ActiveSummon[], id: string): ActiveSummon[] {
	return summons.filter((summon) => summon.id !== id);
}
