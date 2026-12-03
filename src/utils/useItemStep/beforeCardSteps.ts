import type { EffectNode, UseItemNode } from '#types/effectTree.d.ts';

interface ItemWithSteps {
	system?: { activation?: { effects?: EffectNode[] } | null };
}

/** The Use an Item steps of the item that run before its card. They are only at the root. */
export function beforeCardSteps(item: ItemWithSteps | null | undefined): UseItemNode[] {
	return (item?.system?.activation?.effects ?? []).filter(
		(node): node is UseItemNode =>
			node.type === 'useItem' && node.when === 'beforeCard' && !node.parentNode,
	);
}
