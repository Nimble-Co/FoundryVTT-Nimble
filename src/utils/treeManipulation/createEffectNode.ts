import type { EffectNode } from '#types/effectTree.js';
import type { NimbleBoonItem } from '../../documents/item/boon.js';
import { NIMBLE_EFFECT_TYPE } from '../../models/activeEffect/nimbleEffectChoices.js';
import { createApplyEffectNode } from './createApplyEffectNode.js';
import { createDamageNode } from './createDamageNode.js';
import { createDamageOutcomeNode } from './createDamageOutcomeNode.js';
import { createEndConditionsNode } from './createEndConditionsNode.js';
import { createHealingNode } from './createHealingNode.js';
import { createMoveNode } from './createMoveNode.js';
import { createPoolNode } from './createPoolNode.js';
import { createSavingThrowNode } from './createSavingThrowNode.js';
import { createTextNode } from './createTextNode.js';
import { createUseItemNode } from './createUseItemNode.js';
import { createWoundNode } from './createWoundNode.js';
import { flattenEffectsTree } from './flattenEffectsTree.js';
import { reconstructEffectsTree } from './reconstructEffectsTree.js';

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
	let newNode: EffectNode;

	const flattened: EffectNode[] = flattenEffectsTree(effectsTree);
	const targetElement = event.target as HTMLElement | null;
	if (!targetElement) return;

	const parentElement: HTMLElement | null = targetElement.closest('[data-node-id]');
	const parentId = parentElement?.dataset?.nodeId ?? null;
	const parentNode = flattened.find((node) => node.id === parentId);

	if (!nodeType) return;

	if (nodeType === 'applyEffect') {
		newNode = createApplyEffectNode(parentId, context, await createItemEffect(document));
	} else if (nodeType === 'damage') newNode = createDamageNode(parentId, context);
	else if (nodeType === 'damageOutcome') newNode = createDamageOutcomeNode(parentId!, context);
	else if (nodeType === 'endConditions') newNode = createEndConditionsNode(parentId, context);
	else if (nodeType === 'healing') newNode = createHealingNode(parentId, context);
	else if (nodeType === 'move') newNode = createMoveNode(parentId, context);
	else if (nodeType === 'note') newNode = createTextNode(parentId, context);
	else if (nodeType === 'pool') newNode = createPoolNode(parentId, context);
	else if (nodeType === 'savingThrow') newNode = createSavingThrowNode(parentId, context);
	else if (nodeType === 'useItem') newNode = createUseItemNode(parentId, context);
	else if (nodeType === 'wound') newNode = createWoundNode(parentId, context);
	else throw new Error('Invalid node type');

	newNode.parentNode = parentId ?? null;
	newNode.parentContext = context ?? null;

	if (
		parentNode?.type === 'savingThrow' &&
		context === 'sharedRolls' &&
		newNode.type === 'damage'
	) {
		parentNode.sharedRolls ??= [];
		parentNode.sharedRolls.push(newNode);
	}

	if (parentNode?.type === 'damage' || parentNode?.type === 'savingThrow') {
		parentNode.on ??= {};

		if (context !== 'sharedRolls') {
			parentNode.on[context] ??= [];
			parentNode.on[context].push(newNode);
		}
	} else {
		flattened.push(newNode);
	}

	document.update({
		'system.activation.effects': reconstructEffectsTree(flattened),
	} as object as Record<string, unknown>);

	const creationButtons = targetElement.closest('div');
	if (creationButtons) {
		creationButtons.style.display = 'none';
	}
}
