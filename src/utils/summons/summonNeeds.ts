import { activeSummonsOf, countOfSummon } from './activeSummons.js';
import type { SummonDefinition } from './summonRules.js';

export const SUMMON_NEEDS_PATH = 'summonNeeds';

/** One item that only works while a Summon rule has a creature in play. */
export interface SummonNeed {
	itemId: string;
	summonIdentifier: string;
	scaleWithSummon?: boolean;
}

export interface MissingSummon {
	summonIdentifier: string;
	/** the name of the item that summons it, or the identifier when no feature of the holder does */
	source: string;
}

interface NeedHolder {
	getFlag?(scope: string, key: string): unknown;
	system?: { [SUMMON_NEEDS_PATH]?: SummonNeed[]; summons?: SummonDefinition[] };
}

export function summonNeedOf(
	actor: NeedHolder | null | undefined,
	itemId: string,
): SummonNeed | null {
	const needs = actor?.system?.[SUMMON_NEEDS_PATH] ?? [];
	return needs.find((need) => need.itemId === itemId) ?? null;
}

export function summonInPlay(
	actor: NeedHolder | null | undefined,
	summonIdentifier: string,
): boolean {
	return countOfSummon(activeSummonsOf(actor), summonIdentifier) > 0;
}

/** The summon an item is waiting on: null when it needs none, or when that summon is in play. */
export function missingSummonOf(
	actor: NeedHolder | null | undefined,
	itemId: string,
): MissingSummon | null {
	const need = summonNeedOf(actor, itemId);
	if (!need || summonInPlay(actor, need.summonIdentifier)) return null;
	const definition = actor?.system?.summons?.find(
		(summon) => summon.identifier === need.summonIdentifier,
	);
	return {
		summonIdentifier: need.summonIdentifier,
		source: definition?.source || need.summonIdentifier,
	};
}
