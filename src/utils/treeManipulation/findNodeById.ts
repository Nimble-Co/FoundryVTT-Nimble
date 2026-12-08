import type { EffectNode } from '#types/effectTree.js';
import { childListsOf } from './stepChildren.js';

export function findNodeById(nodes: EffectNode[], id: string): EffectNode | null {
	for (const node of nodes) {
		if (node.id === id) return node;

		for (const [, children] of childListsOf(node)) {
			const found = findNodeById(children as EffectNode[], id);
			if (found) return found;
		}
	}

	return null;
}
