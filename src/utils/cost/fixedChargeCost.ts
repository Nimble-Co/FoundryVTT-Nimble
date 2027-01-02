import type { CostReceipt, GiveBackStep, UseCosts } from '#types/costReceipt.d.ts';
import { consumeOnResolvedItemUse } from '#utils/chargePool/chargePoolConsume.js';
import { holdTagsBeforeSpend } from '#utils/chargePool/chargePoolTags.js';
import { getChargeConsumers } from '#utils/chargePool/helpers.js';
import { notifyChargeFailure } from '#utils/chargePool/notifyChargeFailure.js';
import { freeUseOf, refuseChargeCosts } from '#utils/chargePool/refuseChargeCosts.js';
import { giveBackChosenCharges } from '#utils/chargePool/spendChosenCharges.js';
import type { ChargeConsumptionDetail } from '#utils/chargePool/types.js';
import { itemTurnUseKey, usedThisTurn } from '#utils/combat/perTurnUse.js';
import { spendsChargesWithDice } from '#utils/dicePool/spendsChargesWithDice.js';
import { isResourceSpendingAutomationEnabled } from '../../settings/automationSettings.js';
import { turnUseReceipt } from './costLedger.js';
import { UseReceipt } from './useReceipt.js';

interface FixedChargeSpend {
	charges: ChargeConsumptionDetail[];
	receipts: Array<CostReceipt | GiveBackStep>;
	releaseTags?: () => void;
}

/** Which consumers a use of the item spends: none when free of its uses or spent with its dice. */
function chargeUseOf(item: Item, use: Record<string, unknown>) {
	return {
		...freeUseOf(use),
		...(spendsChargesWithDice(item as never) ? { freeOfUses: true as const } : {}),
	};
}

/**
 * What the fixed charge cost of a use takes from each pool, by pool id. A step of the use that
 * spends from the same pool before the cost is paid must leave this much in it.
 */
export function fixedChargesOwed(item: Item, use: Record<string, unknown>): Map<string, number> {
	const owed = new Map<string, number>();
	const { actor } = item;
	if (!isResourceSpendingAutomationEnabled() || actor?.type !== 'character') return owed;
	const { freeUse, freeOfUses, confirmedShortfalls } = chargeUseOf(item, use);
	if (freeOfUses) return owed;
	for (const { poolId, cost } of getChargeConsumers(actor as never, item as never, {
		freeUse,
		confirmedShortfalls,
	})) {
		owed.set(poolId, (owed.get(poolId) ?? 0) + cost);
	}
	return owed;
}

/**
 * Spend the Charge Consumer costs of the item itself. Null, with the reason reported, when the
 * pools cannot pay them together. An item whose charges are spent with its dice spends them there.
 * Until `releaseTags` runs, the pool tags read the charges as not yet spent.
 */
async function spendFixedChargeCost(
	item: Item,
	use: Record<string, unknown>,
): Promise<FixedChargeSpend | null> {
	const { actor } = item;
	if (!isResourceSpendingAutomationEnabled() || actor?.type !== 'character') {
		return { charges: [], receipts: [] };
	}
	const turnUseKey = itemTurnUseKey(item.uuid);
	const usedBefore = usedThisTurn(actor, turnUseKey);
	const spent = await consumeOnResolvedItemUse(item, {
		...chargeUseOf(item, use),
		noRecovery: true,
	});
	if (!spent.ok) {
		if (spent.failure) notifyChargeFailure(item.name, spent.failure);
		return null;
	}
	const charges = spent.consumption ?? [];
	const releaseTags = holdTagsBeforeSpend(actor, charges);
	return {
		charges,
		receipts: [
			async () => {
				releaseTags();
				await giveBackChosenCharges(actor, charges);
			},
			...(!usedBefore && usedThisTurn(actor, turnUseKey) ? [turnUseReceipt(turnUseKey)] : []),
		],
		releaseTags,
	};
}

/** Spend only the fixed charge cost of a use whose try failed. False when the pools cannot pay it. */
export async function spendFixedChargesOnly(
	item: Item,
	use: Record<string, unknown>,
): Promise<boolean> {
	const spent = await spendFixedChargeCost(item, use);
	spent?.releaseTags?.();
	return spent !== null;
}

/**
 * The costs of an item use with the fixed charge cost of the item. The quote checks the charges
 * first. The charges are spent after the other costs, so a pool that cannot pay both refuses the use
 * and the other costs come back.
 */
export function withFixedChargeCost(
	item: Item,
	use: Record<string, unknown>,
	costs: UseCosts,
): UseCosts {
	return {
		approve: async () => !refuseChargeCosts(item, use) && costs.approve(),
		spend: async () => {
			const spent = await costs.spend();
			if (!spent) return null;
			const others = new UseReceipt(item.actor);
			others.add(...spent.receipts);
			const charges = await spendFixedChargeCost(item, use).catch(async (error) => {
				await others.giveBack();
				throw error;
			});
			if (!charges) {
				await others.giveBack();
				return null;
			}
			return {
				...spent,
				receipts: [...spent.receipts, ...charges.receipts],
				charges: charges.charges,
				...(charges.releaseTags ? { releaseTags: charges.releaseTags } : {}),
			};
		},
	};
}
