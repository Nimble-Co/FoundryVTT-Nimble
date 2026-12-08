import { SYSTEM_ID } from '#system';
import { consumeOnResolvedItemUse } from '#utils/chargePool/chargePoolConsume.js';
import { RECOVERY_DOMAIN_FLAG, RECOVERY_GIVEN_FLAG } from '#utils/chargePool/chargePoolReroll.js';
import { itemUseRecoveryDomain } from '#utils/chargePool/itemUseRecovery.js';
import type { ChargeConsumptionDetail } from '#utils/chargePool/types.js';
import type { AttackActivation } from '#utils/damage/attackDelivery.js';
import { critTriggerOutcome } from '#utils/reroll/firesCritTriggers.js';
import { isResourceSpendingAutomationEnabled } from '../../settings/automationSettings.js';

interface TargetToken {
	actor?: { uuid?: string } | null;
}

/** What the recoveries of an item use read of it. */
interface ItemUseOutcome {
	targets?: readonly TargetToken[];
	activation?: AttackActivation;
	isCritical?: boolean;
	isMiss?: boolean;
	discardedCritTriggers?: boolean;
}

interface UseCard {
	flags?: Record<string, { chargeConsumption?: ChargeConsumptionDetail[] } | undefined>;
	update?(data: Record<string, unknown>): Promise<unknown>;
}

/** The card's charge record, with each recovery on the line of the spend from its pool. */
function withRecoveries(
	record: readonly ChargeConsumptionDetail[],
	spentPoolIds: ReadonlySet<string | undefined>,
	recovered: readonly ChargeConsumptionDetail[],
): ChargeConsumptionDetail[] {
	const next = record.map((entry) => ({ ...entry }));
	for (const entry of recovered) {
		const spend = spentPoolIds.has(entry.poolId)
			? next.findLast((line) => line.poolId === entry.poolId)
			: undefined;
		if (spend && entry.recovery) spend.recovery = entry.recovery;
		else next.push(entry);
	}
	return next;
}

/**
 * Give the recoveries that an item use earns, after its card, and write on the card what each
 * gave, so that a reroll can follow them. `spent` is what the fixed charge cost of the use took.
 */
export async function giveItemUseRecovery(
	item: Item,
	card: unknown,
	outcome: ItemUseOutcome,
	spent: readonly ChargeConsumptionDetail[],
): Promise<void> {
	if (!isResourceSpendingAutomationEnabled() || item.actor?.type !== 'character') return;
	const recoveryDomain = itemUseRecoveryDomain(item as never, outcome.targets, outcome.activation);
	const spentPoolIds = new Set(spent.flatMap((entry) => (entry.poolId ? [entry.poolId] : [])));
	const recovered = await consumeOnResolvedItemUse(item, {
		...critTriggerOutcome(outcome),
		freeOfUses: true,
		recoveryDomain,
		spentPoolIds: [...spentPoolIds],
	});

	const useCard = card as UseCard | null;
	const changes: Record<string, unknown> = {};
	if (recovered.consumption?.length) {
		const record = useCard?.flags?.[SYSTEM_ID]?.chargeConsumption ?? [];
		changes[`flags.${SYSTEM_ID}.chargeConsumption`] = withRecoveries(
			record,
			spentPoolIds,
			recovered.consumption,
		);
	}
	if (recovered.recoveryGiven) {
		changes[`flags.${SYSTEM_ID}.${RECOVERY_GIVEN_FLAG}`] = recovered.recoveryGiven;
	}
	if (recoveryDomain.length > 0) {
		changes[`flags.${SYSTEM_ID}.${RECOVERY_DOMAIN_FLAG}`] = recoveryDomain;
	}
	if (Object.keys(changes).length > 0 && useCard?.update) await useCard.update(changes);
}
