import type { CostPayer } from '#types/useCost.d.ts';
import { isResourceSpendingAutomationEnabled } from '../../settings/automationSettings.js';
import type { UsableItem } from '../actorTransformation/unusableReason.js';
import { validateItemChargeConsumption } from '../chargePool/chargePoolConsume.js';
import { resourceCostRefusal, resourceCostsOfUse } from './itemResourceCosts.js';

/**
 * Whether the creature can use the item now: it is not Unusable, it has the charges, and it can
 * pay the least of each Spend or Sacrifice cost. Gives no notice.
 */
export function canUseNow(item: Item | null | undefined): boolean {
	if (!item?.actor) return false;
	if ((item as unknown as UsableItem).unusable) return false;
	if (isResourceSpendingAutomationEnabled() && !validateItemChargeConsumption(item).ok) {
		return false;
	}
	const costs = resourceCostsOfUse(item as never);
	return resourceCostRefusal(item.actor as unknown as CostPayer, costs) === null;
}
