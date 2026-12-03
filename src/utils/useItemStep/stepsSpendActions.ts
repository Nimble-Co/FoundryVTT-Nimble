import type { EffectNode } from '#types/effectTree.d.ts';

interface ItemWithSteps {
	system?: { activation?: { effects?: EffectNode[] } | null };
}

/** Whether a Use an Item step of the item, before the card, adds the actions of the item it uses. */
export function stepsSpendActions(item: unknown): boolean {
	const effects = (item as ItemWithSteps | null)?.system?.activation?.effects ?? [];
	return effects.some(
		(node) =>
			node.type === 'useItem' &&
			node.when === 'beforeCard' &&
			!node.parentNode &&
			!node.freeOf.includes('action'),
	);
}
