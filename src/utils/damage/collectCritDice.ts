import type { CostReceipt } from '#types/costReceipt.d.ts';
import type { CritDiceSpec } from '#types/critDice.d.ts';
import { isRuleAutomationEnabled } from '../../settings/automationSettings.js';
import { rulesOfType } from '../actor/actorRules.js';
import { markTurnUse, usedThisTurn } from '../combat/perTurnUse.js';
import { turnUseReceipt } from '../cost/costLedger.js';
import type { AttackDelivery } from './attackDelivery.js';

/** The crit dice of the attacker's rules for this attack. With Feature Effects off, a row adds them. */
export function collectCritDice(
	attacker: { rules?: unknown } | null | undefined,
	delivery: AttackDelivery | null,
): CritDiceSpec[] {
	if (!isRuleAutomationEnabled() || !delivery) return [];
	return rulesOfType(attacker, 'critDice').flatMap((rule) => {
		const spec = rule.specFor(delivery);
		return spec ? [spec] : [];
	});
}

/** Spend the 1/turn uses of the crit dice a posted roll has. Gives a receipt for each use spent. */
export async function spendCritDiceUses(
	actor: Actor | null | undefined,
	roll: { critDiceKeys?(): string[]; options?: { critDice?: CritDiceSpec[] } } | null | undefined,
): Promise<CostReceipt[]> {
	const receipts: CostReceipt[] = [];
	for (const key of roll?.critDiceKeys?.() ?? []) {
		const spec = roll?.options?.critDice?.find((each) => each.key === key);
		if (!spec?.oncePerTurn) continue;
		const spentBefore = usedThisTurn(actor, key);
		await markTurnUse(actor, key);
		if (!spentBefore && usedThisTurn(actor, key)) receipts.push(turnUseReceipt(key));
	}
	return receipts;
}
