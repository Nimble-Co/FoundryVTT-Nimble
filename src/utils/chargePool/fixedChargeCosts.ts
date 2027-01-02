import { buildEffectiveChargePoolMap, getChargeConsumers } from './helpers.js';

/**
 * What a use of this item spends by itself, with what is left in each pool. With `freeUse`, a cost
 * that allows a use with no charge is left out.
 */
export function fixedChargeCostsOf(
	actor: unknown,
	item: unknown,
	{
		freeUse = false,
		confirmedShortfalls,
	}: Pick<import('./types.js').ChargeContext, 'freeUse' | 'confirmedShortfalls'> = {},
) {
	const typedActor = actor as Parameters<typeof getChargeConsumers>[0] & { type?: string };
	if (typedActor?.type !== 'character') return [];
	const pools = buildEffectiveChargePoolMap(typedActor);
	return getChargeConsumers(typedActor, item as never, { freeUse, confirmedShortfalls })
		.filter((consumer) => !consumer.variable)
		.map((consumer) => ({
			poolId: consumer.poolId,
			label: pools[consumer.poolId]?.label ?? consumer.poolIdentifier,
			amount: consumer.cost,
			current: pools[consumer.poolId]?.current ?? 0,
		}));
}
