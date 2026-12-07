import { isResourceSpendingAutomationEnabled } from '../../settings/automationSettings.js';
import { validateItemChargeConsumption } from './chargePoolConsume.js';
import { notifyChargeFailure } from './notifyChargeFailure.js';

/** The player ticked a use with no charge in the roll window, or a rule gives the use free of its uses. */
export function freeUseOf(context: unknown): { freeUse?: true; freeOfUses?: true } {
	const use = context as { freeUse?: unknown; free?: { of?: unknown } } | null;
	const freeOf = Array.isArray(use?.free?.of) ? use.free.of : [];
	return {
		...(use?.freeUse === true ? { freeUse: true } : {}),
		...(freeOf.includes('uses') ? { freeOfUses: true } : {}),
	};
}

/**
 * Reports why a hero does not have the charges for a use of the item. True when it does not.
 * With resource spending off, charges never stop a use.
 */
export function refuseChargeCosts(item: Item, context: unknown): boolean {
	if (!isResourceSpendingAutomationEnabled()) return false;
	const { ok, failure } = validateItemChargeConsumption(item, freeUseOf(context));
	if (failure) notifyChargeFailure(item.name, failure);
	return !ok;
}
