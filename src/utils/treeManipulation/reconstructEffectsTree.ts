import type { EffectNode } from '#types/effectTree.js';
import { addChild, addEmptyChildLists } from './stepChildren.js';

/** Builds the tree from flattened steps. A child that its parent's kind does not take is dropped. */
export function reconstructEffectsTree(flattened: EffectNode[]) {
	const rootNodes: EffectNode[] = [];
	const nodeMap: Map<string, EffectNode> = new Map();

	for (const node of flattened) {
		nodeMap.set(node.id, foundry.utils.deepClone(node));
	}

	for (const node of flattened) {
		const newNode = nodeMap.get(node.id);
		if (!newNode) throw new Error(`Node with id ${node.id} not found`);

		addEmptyChildLists(newNode);

		const parentNode = nodeMap.get(node.parentNode ?? '') ?? null;
		if (parentNode === null) {
			rootNodes.push(newNode);
			continue;
		}

		addChild(parentNode, node.parentContext, newNode);
	}

	return rootNodes;
}
