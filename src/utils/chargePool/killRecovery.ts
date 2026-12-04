import { SYSTEM_ID } from '#system';
import { critTriggerOutcome } from '#utils/reroll/firesCritTriggers.js';
import { applyRecoveryToActorIfEligible } from './chargePoolRecover.js';
import {
	RECOVERY_DOMAIN_FLAG,
	RECOVERY_GIVEN_FLAG,
	type RecoveryTriggerChange,
} from './chargePoolReroll.js';
import { spentPoolIdsOf } from './itemUseRecovery.js';
import type { ChargeRecoveryGiven, ChargeRecoveryTrigger } from './types.js';

/** Card flag with what the kill refills of the card gave. Its presence means they ran. */
const KILL_RECOVERY_FLAG = 'chargeKillRecovery';

interface KillCard {
	flags?: Record<string, Record<string, unknown> | undefined>;
	system?: { isCritical?: boolean; isMiss?: boolean; discardedCritTriggers?: boolean };
	update?(changes: Record<string, unknown>): Promise<unknown>;
}

type CardFlags = Record<string, unknown> | null | undefined;

const dispositionOf = (token: unknown) => (token as { disposition?: number } | null)?.disposition;

/** An enemy: one token is Friendly and the other Hostile. A Neutral or Secret token is no enemy. */
function isEnemyOf(attackerToken: unknown, killedToken: unknown): boolean {
	const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
	const sides = [dispositionOf(attackerToken), dispositionOf(killedToken)];
	return sides.includes(FRIENDLY) && sides.includes(HOSTILE);
}

/** Whether the kill refills of the card with these system flags already ran. */
function killRecoveryRan(flags: CardFlags): boolean {
	return Array.isArray(flags?.[KILL_RECOVERY_FLAG]);
}

/**
 * Gives the attacker's kill refills once for the card, when it killed one or more enemies. The use
 * of a crit can already have given Crit or Kill; the kill gives it only when the use did not.
 */
export async function giveEnemyKillRecovery(
	card: KillCard,
	attacker: Actor | null,
	attackerToken: unknown,
	killedTokens: readonly unknown[],
	sourceItem: unknown,
): Promise<void> {
	const flags = card.flags?.[SYSTEM_ID];
	if (attacker?.type !== 'character' || killRecoveryRan(flags)) return;
	if (!killedTokens.some((token) => isEnemyOf(attackerToken, token))) return;

	const triggers: Array<'onEnemyKill' | 'onCritOrKill'> = ['onEnemyKill'];
	const useGave = (flags?.[RECOVERY_GIVEN_FLAG] as ChargeRecoveryGiven | undefined) ?? [];
	const critGaveIt =
		critTriggerOutcome(card.system ?? {}).isCritical &&
		useGave.some((entry) => entry.trigger === 'onCritOrKill');
	if (!critGaveIt) triggers.push('onCritOrKill');
	const recoveryUse = {
		domain: (flags?.[RECOVERY_DOMAIN_FLAG] as string[] | undefined) ?? [],
		spentPoolIds: spentPoolIdsOf(sourceItem),
	};
	const given: ChargeRecoveryGiven = [];
	for (const trigger of triggers) {
		await applyRecoveryToActorIfEligible(attacker, trigger, undefined, recoveryUse, given);
	}
	await card.update?.({ [`flags.${SYSTEM_ID}.${KILL_RECOVERY_FLAG}`]: given });
}

/** After a kill of an enemy, Crit or Kill stands whatever a reroll does to the crit. */
export function withKillSettled(
	flags: CardFlags,
	change: RecoveryTriggerChange,
): RecoveryTriggerChange {
	if (!killRecoveryRan(flags)) return change;
	const notCritOrKill = (trigger: ChargeRecoveryTrigger) => trigger !== 'onCritOrKill';
	return {
		takeBack: change.takeBack.filter(notCritOrKill),
		give: change.give.filter(notCritOrKill),
	};
}
