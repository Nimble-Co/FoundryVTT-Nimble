import type { EffectNode } from '#types/effectTree.js';
import { findPrimaryDamageNode } from '#utils/damage/foldBonusIntoPrimaryDamage.js';
import { critTriggerOutcome } from '#utils/reroll/firesCritTriggers.js';
import { flattenEffectsTree } from '#utils/treeManipulation/flattenEffectsTree.js';
import { pendingKeepOf } from './cardRollState.js';

interface AttackCardSystem {
	activation?: { effects?: EffectNode[] } | null;
	isCritical?: boolean;
	isMiss?: boolean;
	discardedCritTriggers?: boolean;
}

function rollsDamage(system: AttackCardSystem): boolean {
	return flattenEffectsTree(system.activation?.effects ?? []).some(
		(node) => node.type === 'damage' && !node.deferredRoll,
	);
}

/**
 * The outcome of the attack roll on an item card, as triggers read it. Null when the card rolls
 * no damage, or while a Keep a Result waits on it.
 */
export function cardAttackOutcome(
	card: { system?: unknown } | null | undefined,
): { isCritical: boolean; isMiss: boolean } | null {
	const system = (card?.system ?? null) as AttackCardSystem | null;
	if (!system || pendingKeepOf(system) || !rollsDamage(system)) return null;
	return critTriggerOutcome({
		isCritical: system.isCritical === true,
		isMiss: system.isMiss === true,
		discardedCritTriggers: system.discardedCritTriggers === true,
	});
}

/**
 * The advantage or disadvantage of the attack on an item card as it is now, after any reroll or
 * change: positive for advantage, negative for disadvantage. 0 when the card has no attack roll.
 */
export function cardAttackRollMode(card: { system?: unknown } | null | undefined): number {
	const system = (card?.system ?? null) as AttackCardSystem | null;
	const roll = findPrimaryDamageNode(flattenEffectsTree(system?.activation?.effects ?? []))?.roll;
	const mode = Number((roll?.options as { rollMode?: unknown } | undefined)?.rollMode);
	return Number.isFinite(mode) ? mode : 0;
}
