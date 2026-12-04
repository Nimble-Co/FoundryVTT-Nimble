import { SYSTEM_ID } from '#system';
import { critTriggerOutcome } from '../reroll/firesCritTriggers.js';
import { applyRecoveryToActorIfEligible } from './chargePoolRecover.js';
import { RECOVERY_DOMAIN_FLAG, type RecoveryTriggerChange } from './chargePoolReroll.js';
import { spentPoolIdsOf } from './itemUseRecovery.js';
import type { ChargeRecoveryGiven, ChargeRecoveryTrigger } from './types.js';

/** Card flag with what the kill refills of the card gave. Its presence means they ran. */
export const KILL_RECOVERY_FLAG = 'chargeKillRecovery';

interface SideToken {
	disposition?: number | null;
}

interface KillCard {
	flags?: Record<string, Record<string, unknown> | undefined>;
	system?: { isCritical?: boolean; isMiss?: boolean; discardedCritTriggers?: boolean };
	update?(changes: Record<string, unknown>): Promise<unknown>;
}

/** An enemy: one token is Friendly and the other Hostile. A Neutral or Secret token is no enemy. */
export function isEnemyOf(attacker: SideToken | null, killed: SideToken | null): boolean {
	const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
	const sides = [attacker?.disposition, killed?.disposition];
	return sides.includes(FRIENDLY) && sides.includes(HOSTILE);
}

/** Whether the kill refills of this card already ran. */
export function killRecoveryRan(card: KillCard): boolean {
	return Array.isArray(card.flags?.[SYSTEM_ID]?.[KILL_RECOVERY_FLAG]);
}

/**
 * Gives the attacker's kill refills once for the card, when it killed one or more enemies. A crit
 * that counted already gave Crit or Kill at use, so the kill gives it only on a card with no crit.
 */
export async function giveEnemyKillRecovery(
	card: KillCard,
	attacker: Actor | null,
	attackerToken: SideToken | null,
	killed: readonly (SideToken | null)[],
	sourceItem: unknown,
): Promise<void> {
	if (attacker?.type !== 'character' || killRecoveryRan(card)) return;
	if (!killed.some((token) => isEnemyOf(attackerToken, token))) return;

	const triggers: Array<'onEnemyKill' | 'onCritOrKill'> = ['onEnemyKill'];
	if (!critTriggerOutcome(card.system ?? {}).isCritical) triggers.push('onCritOrKill');
	const flags = card.flags?.[SYSTEM_ID];
	const use = {
		domain: (flags?.[RECOVERY_DOMAIN_FLAG] as string[] | undefined) ?? [],
		spentPoolIds: spentPoolIdsOf(sourceItem),
	};
	const given: ChargeRecoveryGiven = [];
	for (const trigger of triggers) {
		await applyRecoveryToActorIfEligible(attacker, trigger, undefined, use, given);
	}
	await card.update?.({ [`flags.${SYSTEM_ID}.${KILL_RECOVERY_FLAG}`]: given });
}

/** After a kill of an enemy, Crit or Kill stands whatever a reroll does to the crit. */
export function withKillSettled(
	card: KillCard,
	change: RecoveryTriggerChange,
): RecoveryTriggerChange {
	if (!killRecoveryRan(card)) return change;
	const kept = (trigger: ChargeRecoveryTrigger) => trigger !== 'onCritOrKill';
	return { takeBack: change.takeBack.filter(kept), give: change.give.filter(kept) };
}
