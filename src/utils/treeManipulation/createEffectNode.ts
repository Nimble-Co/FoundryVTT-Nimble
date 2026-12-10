import { stepActionsOf } from '#stepKinds/stepActions.js';
import { isStepType, STEP_SHAPES } from '#stepKinds/stepShapes.js';
import type { EffectNode } from '#types/effectTree.js';
import type { NimbleBaseItem } from '../../documents/item/base.svelte.js';
import { flattenEffectsTree } from './flattenEffectsTree.js';
import { reconstructEffectsTree } from './reconstructEffectsTree.js';
import { addChild, childSlotsOf } from './stepChildren.js';

export async function createEffectNode(
	document: NimbleBaseItem,
	effectsTree: EffectNode[],
	nodeType: string,
	event: Event,
	context: string | null,
): Promise<void> {
	const flattened: EffectNode[] = flattenEffectsTree(effectsTree);
	const targetElement = event.target as HTMLElement | null;
	if (!targetElement) return;

	const parentElement: HTMLElement | null = targetElement.closest('[data-node-id]');
	const parentId = parentElement?.dataset?.nodeId ?? null;
	const parentNode = flattened.find((node) => node.id === parentId);

	if (!nodeType) return;
	if (!isStepType(nodeType)) throw new Error('Invalid node type');

	const newNode = STEP_SHAPES[nodeType].create(parentId ?? null, context ?? null);
	await stepActionsOf(newNode)?.onAdd?.(newNode, document);

	if (parentNode && childSlotsOf(parentNode)) addChild(parentNode, context, newNode);
	else flattened.push(newNode);

	document.update({
		'system.activation.effects': reconstructEffectsTree(flattened),
	} as object as Record<string, unknown>);

	const creationButtons = targetElement.closest('div');
	if (creationButtons) {
		creationButtons.style.display = 'none';
	}
}
