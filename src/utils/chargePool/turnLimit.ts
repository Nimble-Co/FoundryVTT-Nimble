import { isInStartedCombat } from '../combat/combatsHolding.js';
import type { ChargePoolMap, ChargeRecoveryTrigger } from './types.js';

const TURN_TRIGGERS: ReadonlySet<ChargeRecoveryTrigger> = new Set([
	'onTurnStart',
	'onAnyTurnStart',
	'onRoundStart',
]);

/** A 1/turn or 1/round pool: it refills to max when a turn or a round starts, with no condition. */
export function refillsEachTurn(recoveries: unknown): boolean {
	if (!Array.isArray(recoveries)) return false;
	return recoveries.some(
		(recovery) =>
			recovery?.mode === 'refresh' &&
			TURN_TRIGGERS.has(recovery.trigger) &&
			Object.keys(recovery.predicate ?? {}).length < 1,
	);
}

/** Out of combat there are no turns, so a 1/turn or 1/round pool has no limit. */
export function isUnlimitedOutsideCombat(
	actor: { uuid?: string | null } | null | undefined,
	recoveries: unknown,
): boolean {
	return refillsEachTurn(recoveries) && !isInStartedCombat(actor);
}

/** The pools, with each 1/turn or 1/round pool full. */
export function withTurnPoolsFull(pools: ChargePoolMap): ChargePoolMap {
	return Object.fromEntries(
		Object.entries(pools).map(([poolId, pool]) => [
			poolId,
			refillsEachTurn(pool.recoveries) ? { ...pool, current: pool.max } : pool,
		]),
	);
}
