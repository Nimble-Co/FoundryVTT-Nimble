import { stepShapeOf } from '#stepKinds/stepShapes.js';
import type { EffectNode, TextNode } from '#types/effectTree.js';

/** Damage for one target together, the targets in the order they first show. */
function byTarget(nodes: EffectNode[]): EffectNode[] {
	const groups = new Map<string, EffectNode[]>();
	for (const node of nodes) {
		const key = (node as { forTarget?: string }).forTarget ?? '';
		groups.set(key, [...(groups.get(key) ?? []), node]);
	}
	return [...groups.values()].flat();
}

/** The steps of a card by card section, in the order the card shows the sections. */
export function groupNodes(nodes: EffectNode[]) {
	const damageNodes: EffectNode[] = [];
	const healingNodes: EffectNode[] = [];
	const applyEffectNodes: EffectNode[] = [];
	const moveNodes: EffectNode[] = [];
	const poolNodes: EffectNode[] = [];
	const savingThrowNodes: EffectNode[] = [];
	const useItemNodes: EffectNode[] = [];
	// A step after a save in the list shows after the saves, as the last line.
	const useItemNodesAfterSaves: EffectNode[] = [];
	const textNodes: Map<string, EffectNode[]> = new Map([
		['flavor', []],
		['warning', []],
		['general', []],
		['reminder', []],
	]);

	for (const node of nodes) {
		switch (stepShapeOf(node)?.cardGroup(node)) {
			case 'damage':
				damageNodes.push(node);
				break;
			case 'healing':
				healingNodes.push(node);
				break;
			case 'effectRows':
				applyEffectNodes.push(node);
				break;
			case 'notes':
				textNodes.get((node as TextNode).noteType)?.push(node);
				break;
			case 'move':
				moveNodes.push(node);
				break;
			case 'pool':
				poolNodes.push(node);
				break;
			case 'save':
				savingThrowNodes.push(node);
				break;
			case 'useItem':
				if (savingThrowNodes.length > 0) useItemNodesAfterSaves.push(node);
				else useItemNodes.push(node);
				break;
		}
	}

	return [
		Array.from(textNodes.values()).flat(),
		byTarget(damageNodes),
		healingNodes,
		applyEffectNodes,
		moveNodes,
		poolNodes,
		useItemNodes,
		// To ensure each saving throw is in its own group, wrap each node in an array
		...savingThrowNodes.map((node) => [node]),
		useItemNodesAfterSaves,
	];
}
