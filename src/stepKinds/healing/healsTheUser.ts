import type { HealingNode } from '#types/effectTree.js';

/** A healing step that goes to the one who used the item. A Set HP step always does. */
export function healsTheUser(node: Pick<HealingNode, 'healingType' | 'recipient'>): boolean {
	return node.recipient === 'self' || node.healingType === 'setHp';
}
