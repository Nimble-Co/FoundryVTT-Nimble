import type { ScalingDelta } from '#types/spellScaling.js';
import getDeterministicBonus from '../../dice/getDeterministicBonus.js';
import type { SummonPool } from './activeSummons.js';
import type { SummonDefinition } from './summonRules.js';

/** Resolve once per cast, including friends brought into play directly from Companions. */
export default function createSummonPools(
	definition: SummonDefinition,
	rollData: Record<string, unknown>,
	appliedDeltas: readonly ScalingDelta[] = [],
): SummonPool[] {
	const upcastSteps = Number(rollData.upcastSteps ?? 0);
	const pools = (definition.rules.usePools ?? []).filter((pool) => pool.identifier.trim());
	return pools.map((pool) => {
		const identifier = pool.identifier.trim();
		const base = getDeterministicBonus(pool.max, rollData as never);
		let bonus = 0;
		for (const delta of appliedDeltas) {
			if (delta.operation !== 'addUses') continue;
			if (delta.poolIdentifier ? delta.poolIdentifier !== identifier : pools.length !== 1) continue;
			bonus += (delta.value ?? 1) * upcastSteps;
		}
		const max = Math.max(0, Math.trunc((base ?? 0) + bonus));
		return {
			identifier,
			unit: pool.unit ?? 'use',
			max,
			remaining: max,
			dismissWhenEmpty: pool.dismissWhenEmpty,
		};
	});
}
