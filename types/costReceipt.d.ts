import type { ResourceCost } from '#types/resourceCost.d.ts';
import type { PaidUseCost, UseCost } from '#types/useCost.d.ts';
import type { ChargeConsumptionDetail } from '#utils/chargePool/types.ts';

/** Gives back one thing that a use spent or changed. */
export type GiveBackStep = () => Promise<unknown>;

/** What one use paid, kept to give it back later. */
export interface CostReceipt {
	cost: UseCost;
	paid: PaidUseCost;
}

/** The costs a use spent or sacrificed. */
export interface CostsSpent {
	/** The costs as the use took them. With Resource Spending off, the amounts the use needed. */
	taken: ResourceCost[];
	/** The costs that went beyond what the creature had, whose consequences still apply. */
	beyond: ResourceCost[];
}

/** What an item use spent: the receipts to give back, and the costs as taken, for the card. */
export interface UseSpend extends CostsSpent {
	receipts: Array<CostReceipt | GiveBackStep>;
	/** What the fixed charge cost of the item took from each pool, for the card. */
	charges?: ChargeConsumptionDetail[];
	/** Until this runs, the pool tags read the fixed charge cost as not yet spent. */
	releaseTags?: () => void;
}

/** What one item use costs. */
export interface UseCosts {
	/**
	 * Check the costs, ask what the player must confirm, and spend nothing. False stops the use;
	 * the step reports why.
	 */
	approve(): Promise<boolean>;
	/**
	 * Check the costs again and spend them. It asks only what the player has not confirmed. Null
	 * stops the use; the step reports why.
	 */
	spend(): Promise<UseSpend | null>;
}
