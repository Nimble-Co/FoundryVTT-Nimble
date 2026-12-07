import type { UseItemNode } from '#types/effectTree.js';

export function createUseItemNode(
	parentNode: string | null = null,
	context: string | null = null,
): UseItemNode {
	return {
		id: foundry.utils.randomID(),
		type: 'useItem',
		items: [],
		when: 'beforeCard',
		text: '',
		freeOf: [],
		noTempHp: false,
		notCurrentForm: false,
		parentContext: context,
		parentNode,
	};
}
