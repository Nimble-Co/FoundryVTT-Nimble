interface ImmunityData {
	conditionImmunities?: Set<string>;
	conditionImmunitiesHeld?: Set<string>;
}

/** Immune and not held: a held condition goes on and does nothing. */
function blocks(system: unknown, conditionId: string): boolean {
	const data = system as ImmunityData | undefined;
	return (
		!!data?.conditionImmunities?.has(conditionId) && !data.conditionImmunitiesHeld?.has(conditionId)
	);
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
	if (blocks(context.target.system, context.condition)) return false;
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
	return blocks(actor?.system, conditionId);
}
