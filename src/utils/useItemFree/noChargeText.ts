import { rulePoolState } from '#utils/chargePool/ruleChargeGate.js';
import localize from '#utils/localize.js';

/** Why a free use cannot be made: its charge pool has no charge left. */
export function noChargeText(actor: Actor | null | undefined, pool: string): string {
	const label = rulePoolState(actor, pool)?.label ?? pool;
	return localize('NIMBLE.chat.freeUse.noCharge', { pool: label });
}
