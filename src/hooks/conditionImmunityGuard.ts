import type { DormantConditionData } from '../utils/actor/dormantConditions.js';

type ImmunityData = DormantConditionData & { conditionImmunities?: Set<string> };

/** Immune and not dormant: a dormant condition goes on and does nothing. */
function blocksCondition(system: unknown, conditionId: string): boolean {
	const data = system as ImmunityData | undefined;
	return !!data?.conditionImmunities?.has(conditionId) && !data.dormantImmunities?.has(conditionId);
}

/**
 * Hook listener for nimble.preApplyCondition that blocks conditions
 * the target actor is immune to. Immunity is populated by
 * ConditionImmunityRule during data preparation.
 */
export function conditionImmunityGuard(context: {
	target: { system?: unknown };
	condition: string;
}): boolean | undefined {
	if (blocksCondition(context.target.system, context.condition)) return false;
	return undefined;
}

/**
 * Check whether an actor is immune to a given condition.
 * Used by automaticConditions.ts to guard the direct toggleStatusEffect path.
 */
export function isConditionImmune(
	actor: { system?: unknown } | null | undefined,
	conditionId: string,
): boolean {
	return blocksCondition(actor?.system, conditionId);
}
