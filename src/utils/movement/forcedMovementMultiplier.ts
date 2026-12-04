interface DistanceRule {
	type?: string;
	multiplier?: number;
	movementMode?: string;
	test?: () => boolean;
}

/**
 * How many times as far Forced Movement moves this creature: the highest multiplier of its
 * Forced Movement Distance rules for the token's movement mode, or 1 with none.
 */
export function forcedMovementMultiplier(
	actor: { rules?: Iterable<unknown> } | null | undefined,
	movementAction: string | null | undefined,
): number {
	const multipliers: number[] = [];
	for (const rule of (actor?.rules ?? []) as Iterable<DistanceRule>) {
		if (rule.type !== 'forcedMovementDistance') continue;
		const mode = rule.movementMode || 'any';
		if (mode !== 'any' && mode !== movementAction) continue;
		if (rule.test && !rule.test()) continue;
		const multiplier = Number(rule.multiplier);
		if (Number.isFinite(multiplier) && multiplier >= 0) multipliers.push(multiplier);
	}
	return multipliers.length ? Math.max(...multipliers) : 1;
}
