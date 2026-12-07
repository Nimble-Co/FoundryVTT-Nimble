import type { UseItemNode } from '#types/effectTree.d.ts';

/** Whether a Use an Item step has a row on the card: a button, or text to read. */
export function showsOnCard(node: Pick<UseItemNode, 'when' | 'text'>): boolean {
	return node.when === 'button' || !!node.text.trim();
}
