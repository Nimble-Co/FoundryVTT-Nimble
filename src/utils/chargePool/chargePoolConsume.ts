import { itemTurnUseKey, markTurnUse, usedThisTurn } from '../combat/perTurnUse.js';
import { emitCancelable, emitForCharacter } from './chargePoolHooks.js';
import {
	applyRecoveryTriggersToPools,
	areChargePoolMapsEqual,
	buildEffectiveChargePoolMap,
	clampCurrentToMax,
	findConflictingVariablePools,
	findUnofferableVariableSpends,
	getApplicableUsageTriggers,
	getChargeConsumers,
	isCharacterActor,
	persistChargePoolMap,
	resolveRecoveryTrigger,
	toFiniteNonNegativeInteger,
} from './helpers.js';
import type {
	CharacterActorLike,
	ChargeConsumerState,
	ChargeConsumptionDetail,
	ChargeContext,
	ChargePoolMap,
	ChargeRecoveryGiven,
	ChargeValidationFailure,
	ChargeValidationResult,
	RuleBackedItem,
} from './types.js';

function spendsTurnUse(consumers: readonly ChargeConsumerState[]): boolean {
	return consumers.some((consumer) => consumer.oncePerTurn === true);
}

type PoolTally = Map<string, { identifier: string; required: number }>;

/**
 * What the consumers ask of each pool together, or the failure of a consumer whose pool is
 * missing. Summed per pool, not one consumer at a time: costs that each fit alone can still
 * overdraw the pool together. A variable consumer asks for its minimum.
 */
function requiredByPool(
	item: Item,
	consumers: readonly ChargeConsumerState[],
	pools: ChargePoolMap,
): PoolTally | ChargeValidationFailure {
	const tally: PoolTally = new Map();
	for (const consumer of consumers) {
		if (!pools[consumer.poolId]) {
			console.warn(
				`[Nimble] chargeConsumer could not resolve pool "${consumer.poolIdentifier}" ` +
					`on item "${item.name}". Check that a matching chargePool rule exists ` +
					`and the identifier is spelled correctly.`,
			);
			return {
				code: 'poolMissing',
				poolIdentifier: consumer.poolIdentifier,
				poolLabel: consumer.poolIdentifier,
				required: consumer.cost,
				available: 0,
			};
		}
		const minimum = consumer.variable ? Math.max(1, consumer.cost) : consumer.cost;
		const entry = tally.get(consumer.poolId);
		if (entry) entry.required += minimum;
		else tally.set(consumer.poolId, { identifier: consumer.poolIdentifier, required: minimum });
	}
	return tally;
}

/** The first pool that holds less than the consumers ask of it, or null. */
function shortPool(tally: PoolTally, pools: ChargePoolMap): ChargeValidationFailure | null {
	for (const [poolId, { identifier, required }] of tally) {
		const available = toFiniteNonNegativeInteger(pools[poolId].current);
		if (available < required) {
			return {
				code: 'insufficientCharges',
				poolIdentifier: identifier,
				poolLabel: pools[poolId].label,
				required,
				available,
			};
		}
	}
	return null;
}

/**
 * With `freeUse`, a consumer that allows a use with no charge asks for none. With `freeOfUses`,
 * no consumer asks for any.
 */
function validateItemChargeConsumption(
	item: Item | null | undefined,
	{ freeUse = false, freeOfUses = false, confirmedShortfalls }: ChargeContext = {},
): ChargeValidationResult {
	if (!item || freeOfUses) return { ok: true };
	const ruleBackedItem = item as RuleBackedItem;
	const actor = item.actor;
	if (!isCharacterActor(actor)) return { ok: true };

	// An item that asks for two player-chosen spends from one pool cannot be
	// honoured as written, so the use is refused rather than silently spending
	// for only one of them. See findConflictingVariablePools.
	const [conflict] = findConflictingVariablePools(actor, ruleBackedItem);
	if (conflict) {
		return {
			ok: false,
			failure: {
				code: 'conflictingConsumers',
				poolIdentifier: conflict.poolIdentifier,
				poolLabel: conflict.poolIdentifier,
				required: conflict.cost,
				available: 0,
			},
		};
	}

	const pools = buildEffectiveChargePoolMap(actor);
	// Variable consumers are validated too, against their minimum: an item whose
	// only cost is "spend any amount" still has nothing to do on an empty pool.
	const consumers = getChargeConsumers(actor, ruleBackedItem, {
		includeVariable: true,
		freeUse,
		confirmedShortfalls,
	});
	if (spendsTurnUse(consumers) && usedThisTurn(actor, itemTurnUseKey(item.uuid))) {
		return {
			ok: false,
			failure: {
				code: 'usedThisTurn',
				poolIdentifier: '',
				poolLabel: '',
				required: 0,
				available: 0,
			},
		};
	}

	const required = requiredByPool(item, consumers, pools);
	if ('code' in required) return { ok: false, failure: required };

	// See findUnofferableVariableSpends: an amount the activation could never ask
	// about is an authoring mistake, not a spend of nothing.
	const [unofferable] = findUnofferableVariableSpends(actor, ruleBackedItem);
	if (unofferable) {
		return {
			ok: false,
			failure: {
				code: 'unofferableSpend',
				poolIdentifier: unofferable.poolIdentifier,
				poolLabel: unofferable.poolLabel,
				required: unofferable.minimum,
				available: unofferable.available,
			},
		};
	}

	const short = shortPool(required, pools);
	if (short) {
		// A variable spend still needs a valid player choice. Only fixed costs can be confirmed.
		if (consumers.some((consumer) => consumer.variable)) return { ok: false, failure: short };
		const shortfalls = [...required].flatMap(([poolId, cost]) => {
			const { current, label } = pools[poolId];
			return current < cost.required
				? [{ poolId, label, required: cost.required, available: current }]
				: [];
		});
		return { ok: false, failure: short, shortfalls };
	}

	return { ok: true };
}

async function consumeOnResolvedItemUse(
	item: Item | null | undefined,
	context: ChargeContext = {},
): Promise<ChargeValidationResult> {
	if (!item) return { ok: true };
	const ruleBackedItem = item as RuleBackedItem;
	const actor = item.actor;
	if (!isCharacterActor(actor)) return { ok: true };

	const currentPools = buildEffectiveChargePoolMap(actor);
	const consumers = context.freeOfUses
		? []
		: getChargeConsumers(actor, ruleBackedItem, {
				freeUse: context.freeUse === true,
				confirmedShortfalls: context.confirmedShortfalls,
			});

	const consumption: ChargeConsumptionDetail[] = [];
	const consumptionByPoolId = new Map<string, ChargeConsumptionDetail>();
	const consumedPoolIds = new Set<string>();
	const nextPools = foundry.utils.deepClone(currentPools) as typeof currentPools;
	const triggers = getApplicableUsageTriggers(context);

	const required = requiredByPool(item, consumers, nextPools);
	if ('code' in required) return { ok: false, failure: required };
	const short = shortPool(required, nextPools);
	if (short) return { ok: false, failure: short };

	const beforeConsumePayload = {
		item: ruleBackedItem as Item.Implementation,
		actor: actor as CharacterActorLike,
		pools: consumers.map((c) => {
			const pool = nextPools[c.poolId];
			return {
				poolId: c.poolId,
				poolLabel: pool?.label ?? c.poolIdentifier,
				cost: c.cost,
				currentValue: pool?.current ?? 0,
			};
		}),
		context,
	};

	if (!emitCancelable('beforeConsume', beforeConsumePayload)) {
		return {
			ok: false,
			failure: {
				code: 'consumptionBlocked',
				poolIdentifier: '',
				poolLabel: '',
				required: 0,
				available: 0,
			},
		};
	}

	for (const consumer of consumers) {
		const pool = nextPools[consumer.poolId];
		pool.current = clampCurrentToMax(pool.current - consumer.cost, pool.max);
		if (consumer.cost > 0) consumedPoolIds.add(consumer.poolId);
	}

	const recoveryGiven: ChargeRecoveryGiven = [];
	const postRecoveryPools = applyRecoveryTriggersToPools(
		actor,
		nextPools,
		triggers,
		recoveryGiven,
		{
			domain: context.recoveryDomain ?? [],
			spentPoolIds: new Set([...consumedPoolIds, ...(context.spentPoolIds ?? [])]),
		},
	);

	for (const poolId of consumedPoolIds) {
		const preConsumptionPool = currentPools[poolId];
		const postConsumptionPool = nextPools[poolId];
		const postRecoveryPool = postRecoveryPools[poolId];

		if (!preConsumptionPool || !postConsumptionPool || !postRecoveryPool) continue;

		const previousValue = preConsumptionPool.current;
		const currentValue = postConsumptionPool.current;
		const change = currentValue - previousValue;

		consumptionByPoolId.set(poolId, {
			poolId,
			poolLabel: postRecoveryPool.label,
			previousValue,
			currentValue,
			maxValue: postRecoveryPool.max,
			...(postRecoveryPool.hideMax ? { hideMax: true } : {}),
			change,
		});
	}

	for (const [poolId, postRecoveryPool] of Object.entries(postRecoveryPools)) {
		const postConsumptionPool = nextPools[poolId];
		if (!postConsumptionPool) continue;
		if (postConsumptionPool.current === postRecoveryPool.current) continue;

		const recovery: NonNullable<ChargeConsumptionDetail['recovery']> = {
			trigger: resolveRecoveryTrigger(postRecoveryPool, triggers),
			previousValue: postConsumptionPool.current,
			newValue: postRecoveryPool.current,
		};

		const existingEntry = consumptionByPoolId.get(poolId);
		if (existingEntry) {
			existingEntry.recovery = recovery;
			continue;
		}

		const preConsumptionPool = currentPools[poolId];
		const previousValue = preConsumptionPool?.current ?? postConsumptionPool.current;
		const currentValue = postConsumptionPool.current;
		const change = currentValue - previousValue;

		consumptionByPoolId.set(poolId, {
			poolId,
			poolLabel: postRecoveryPool.label,
			previousValue,
			currentValue,
			maxValue: postRecoveryPool.max,
			...(postRecoveryPool.hideMax ? { hideMax: true } : {}),
			change,
			recovery,
		});
	}

	consumption.push(...consumptionByPoolId.values());

	if (!areChargePoolMapsEqual(currentPools, postRecoveryPools)) {
		await persistChargePoolMap(actor, postRecoveryPools);

		emitForCharacter(actor, 'consumed', {
			item: ruleBackedItem as Item.Implementation,
			actor: actor as CharacterActorLike,
			consumption: consumption.map((c) => ({
				poolId:
					Object.entries(postRecoveryPools).find(([, p]) => p.label === c.poolLabel)?.[0] ?? '',
				poolLabel: c.poolLabel,
				previousValue: c.previousValue,
				currentValue: c.currentValue,
				cost: Math.abs(c.change),
			})),
		});

		const recoveryEntries = consumption
			.filter((c) => c.recovery)
			.map((c) => ({
				poolId:
					Object.entries(postRecoveryPools).find(([, p]) => p.label === c.poolLabel)?.[0] ?? '',
				poolLabel: c.poolLabel,
				previousValue: c.recovery!.previousValue,
				newValue: c.recovery!.newValue,
				recoveredAmount: c.recovery!.newValue - c.recovery!.previousValue,
			}));

		if (recoveryEntries.length > 0) {
			const primaryTrigger = recoveryEntries[0].poolId
				? resolveRecoveryTrigger(postRecoveryPools[recoveryEntries[0].poolId], triggers)
				: (triggers[0] ?? 'onHit');
			emitForCharacter(actor, 'recovered', {
				actor: actor as CharacterActorLike,
				trigger: primaryTrigger,
				recovery: recoveryEntries,
			});
		}

		for (const [poolId, postRecoveryPool] of Object.entries(postRecoveryPools)) {
			const prePool = currentPools[poolId];
			if (!prePool || prePool.current === postRecoveryPool.current) continue;
			emitForCharacter(actor, 'changed', {
				actor: actor as CharacterActorLike,
				poolId,
				poolLabel: postRecoveryPool.label,
				previousValue: prePool.current,
				newValue: postRecoveryPool.current,
				maxValue: postRecoveryPool.max,
				reason: 'consume',
				trigger: triggers[0],
			});
		}
	}

	if (spendsTurnUse(consumers)) await markTurnUse(actor, itemTurnUseKey(item.uuid));

	return {
		ok: true,
		consumption,
		...(recoveryGiven.length > 0 ? { recoveryGiven } : {}),
	};
}

export { validateItemChargeConsumption, consumeOnResolvedItemUse };
