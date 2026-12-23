import type { EffectNode } from '#types/effectTree.js';
import { flattenEffectsTree } from '#utils/treeManipulation/flattenEffectsTree.js';

const NEVER_ROLLS = ['ancestry', 'ancestryBonus', 'background', 'boon', 'class', 'subclass'];

/** A die in a formula, after its @ values are taken out: "1d6", "(@will)d8", "d%". */
const hasDice = (formula: unknown) =>
	/d(\d|%|F)/i.test(String(formula ?? '').replace(/@[\w.]+/g, ''));

/** A step with no dice of its own that reads `@cost`: the cost threw its dice, as Hit Dice do. */
export const rolledByTheCost = (formula: unknown): boolean =>
	!hasDice(formula) && /@cost\b/.test(String(formula ?? ''));

/**
 * True when a use of the item rolls dice at once: a healing step with dice, or a damage step that
 * does not wait for a later roll and whose dice the cost did not throw.
 */
export function rollsDiceNow(itemType: string, effects: readonly unknown[] | undefined): boolean {
	if (NEVER_ROLLS.includes(itemType)) return false;
	return flattenEffectsTree([...(effects ?? [])] as EffectNode[]).some(
		(node) =>
			(node.type === 'healing' && hasDice(node.formula)) ||
			(node.type === 'damage' && !node.deferredRoll && !rolledByTheCost(node.formula)),
	);
}
