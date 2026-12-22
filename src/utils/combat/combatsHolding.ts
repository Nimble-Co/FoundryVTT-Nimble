export interface HoldingCombat {
	id: string | null;
	started?: boolean;
	combatants?: { contents?: { actor?: { uuid?: string | null } | null }[] };
}

/** The combats whose combatants include the actor, the combat this client views first. */
export function combatsHolding(
	actor: { uuid?: string | null } | null | undefined,
): HoldingCombat[] {
	const uuid = actor?.uuid;
	if (!uuid) return [];
	const all = [game.combat, ...(game.combats?.contents ?? [])] as unknown as (
		| HoldingCombat
		| null
		| undefined
	)[];
	const holding = all.filter(
		(combat): combat is HoldingCombat =>
			!!combat && (combat.combatants?.contents ?? []).some((entry) => entry.actor?.uuid === uuid),
	);
	return [...new Set(holding)];
}

/** Whether a started combat holds the actor, also one that this client does not view. */
export function isInStartedCombat(actor: { uuid?: string | null } | null | undefined): boolean {
	return combatsHolding(actor).some((combat) => combat.started === true);
}
