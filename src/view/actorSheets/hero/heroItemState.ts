import type { NimbleCharacter } from '#documents/actor/character.js';
import resolveCharacterItemActionCost, {
	type ActivatableItem,
} from '#documents/actor/resolveCharacterItemActionCost.js';
import { activeOrigins } from '#utils/actor/activeOrigins.js';
import { validateItemChargeConsumption } from '#utils/chargePool/chargePoolConsume.js';
import { getPools, getPoolsForItem } from '#utils/chargePool/chargePoolSync.js';
import { getChargeConsumers } from '#utils/chargePool/helpers.js';
import type { ChargePoolState, RuleBackedItem } from '#utils/chargePool/types.js';
import {
	dicePoolConsumerSelectionCap,
	getDicePoolConsumers,
} from '#utils/dicePool/dicePoolConsumers.js';
import { getPools as getDicePools } from '#utils/dicePool/dicePoolSync.js';
import { isResourceSpendingAutomationEnabled } from '../../../settings/automationSettings.js';
import { recoveryOf } from '../shared/poolRecovery.ts';
import type {
	ChargeGateLike,
	DiceConsumerLike,
	HeroItemState,
	ItemPoolLike,
} from './heroSource.ts';

const triggersOf = (pool: ChargePoolState) =>
	(pool.recoveries ?? [])
		// Clearing a pool at encounter end doesn't give any uses back.
		.filter((entry) => entry.mode === 'refresh' || !(Number(entry.value) <= 0))
		.map((entry) => entry.trigger);

function poolsOf(actor: NimbleCharacter, item: Item, all: ChargePoolState[]): ItemPoolLike[] {
	const document = actor as unknown as Actor.Implementation;
	const consumers = getChargeConsumers(
		document as unknown as Parameters<typeof getChargeConsumers>[0],
		item as unknown as RuleBackedItem,
		{ includeVariable: true },
	);
	return getPoolsForItem(document, item.id ?? '', all).map((pool) => {
		const spends = consumers.filter((consumer) => consumer.poolId === pool.id);
		const total = spends.reduce((sum, consumer) => sum + consumer.cost, 0);
		return {
			id: pool.id,
			label: pool.label,
			current: pool.current,
			max: pool.max,
			hideMax: pool.hideMax,
			need: Math.max(1, total),
			sharedCost:
				pool.scope === 'actor' && spends.every((entry) => !entry.variable && !entry.allowFree)
					? total
					: undefined,
			per: recoveryOf(triggersOf(pool)),
		};
	});
}

export function gateOf(
	item: Item,
	all: ChargePoolState[] = getPools(item.actor),
): ChargeGateLike | null {
	if (!isResourceSpendingAutomationEnabled()) return null;
	// The sheet cannot know if the player ticks a use with no charge, so it does not block it.
	const result = validateItemChargeConsumption(item, { freeUse: true });
	if (result.ok || !result.failure) return null;
	const { failure } = result;
	const pool =
		all.find(
			(entry) => entry.identifier === failure.poolIdentifier && entry.sourceItemId === item.id,
		) ?? all.find((entry) => entry.identifier === failure.poolIdentifier);
	// A friend has a single use of its own. Never waive shared pools or a second cost.
	let canRepeatSummon = false;
	if (
		failure.code === 'insufficientCharges' &&
		item.type === 'feature' &&
		pool?.scope === 'item' &&
		pool.sourceItemId === item.id &&
		pool.max === 1 &&
		pool.current === 0 &&
		recoveryOf(triggersOf(pool)) === 'safeRest'
	) {
		const consumers = getChargeConsumers(
			item.actor as unknown as Parameters<typeof getChargeConsumers>[0],
			item as unknown as RuleBackedItem,
			{ includeVariable: true },
		);
		const [only] = consumers;
		canRepeatSummon =
			consumers.length === 1 &&
			only.poolId === pool.id &&
			only.cost === 1 &&
			!only.variable &&
			!only.oncePerTurn;
	}
	return {
		...(canRepeatSummon ? { canRepeatSummon } : {}),
		code: failure.code as ChargeGateLike['code'],
		shortfalls: result.shortfalls,
		poolLabel: pool?.label ?? failure.poolLabel,
		poolMax: pool?.max ?? 0,
		per: pool ? recoveryOf(triggersOf(pool)) : null,
	};
}

function diceConsumersByItem(actor: NimbleCharacter): Map<string, DiceConsumerLike[]> {
	const document = actor as unknown as Actor.Implementation;
	const byItem = new Map<string, DiceConsumerLike[]>();
	for (const pool of getDicePools(document)) {
		for (const consumer of getDicePoolConsumers(document, pool)) {
			const entry: DiceConsumerLike = {
				ruleId: consumer.ruleId,
				poolId: pool.id,
				label: consumer.ruleLabel || consumer.itemName,
				cap: dicePoolConsumerSelectionCap(
					document as unknown as Parameters<typeof dicePoolConsumerSelectionCap>[0],
					consumer,
				),
				maximize: consumer.selectionOutcome === 'maximize',
			};
			byItem.set(consumer.itemId, [...(byItem.get(consumer.itemId) ?? []), entry]);
		}
	}
	return byItem;
}

/** What the system works out for each item of the hero: action cost, pools, gate, active, dice consumers. */
export function heroItemStates(actor: NimbleCharacter): Record<string, HeroItemState> {
	const all = getPools(actor as unknown as Actor.Implementation);
	const consumers = diceConsumersByItem(actor);
	const origins = activeOrigins(actor.effects);
	const states: Record<string, HeroItemState> = {};
	for (const item of actor.reactive.items) {
		const id = item.id ?? '';
		states[id] = {
			actionCost: resolveCharacterItemActionCost(
				actor as unknown as Parameters<typeof resolveCharacterItemActionCost>[0],
				item as unknown as ActivatableItem,
			),
			pools: poolsOf(actor, item, all),
			gate: gateOf(item, all),
			active: origins.has(item.uuid ?? ''),
			diceConsumers: consumers.get(id) ?? [],
		};
	}
	return states;
}
