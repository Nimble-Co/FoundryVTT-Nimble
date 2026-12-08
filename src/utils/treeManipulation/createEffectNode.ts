import { isStepType, STEP_SHAPES } from '#stepKinds/stepShapes.js';
import type { EffectNode } from '#types/effectTree.js';
import type { NimbleBoonItem } from '../../documents/item/boon.js';
import { NIMBLE_EFFECT_TYPE } from '../../models/activeEffect/nimbleEffectChoices.js';
import { flattenEffectsTree } from './flattenEffectsTree.js';
import { reconstructEffectsTree } from './reconstructEffectsTree.js';
import { addChild, childSlotsOf } from './stepChildren.js';

/** A new effect on the item for an Apply Effect node; it stays on the item (`transfer: false`). */
async function createItemEffect(document: NimbleBoonItem): Promise<string | null> {
	const [effect] =
		((await document.createEmbeddedDocuments('ActiveEffect', [
			{ name: document.name, img: document.img, type: NIMBLE_EFFECT_TYPE, transfer: false },
		] as never)) as unknown as { id: string }[] | undefined) ?? [];
	return effect?.id ?? null;
}

export async function createEffectNode(
	document: NimbleBoonItem,
	effectsTree: EffectNode[],
	nodeType: string,
	event: Event,
	context: string,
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
	if (newNode.type === 'applyEffect') newNode.effectId = await createItemEffect(document);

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
