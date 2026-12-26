import type { ApplyEffectNode } from '#types/effectTree.js';
import type { StepShape } from '#types/stepKind.d.ts';
import localize from '#utils/localize.js';

/** A step for the user or for every hero applies when the item is used, unless it waits for a click. */
export const appliesOnUse = (node: Pick<ApplyEffectNode, 'recipient' | 'waitsForClick'>) =>
	(node.recipient === 'self' || node.recipient === 'heroes') && !node.waitsForClick;

export const applyEffectShape: StepShape<ApplyEffectNode> = {
	type: 'applyEffect',
	label: () => localize('NIMBLE.activationEffects.applyEffect'),
	create: (parentNode, context) => ({
		id: foundry.utils.randomID(),
		type: 'applyEffect',
		effectId: null,
		recipient: 'targets',
		tempHealingNodeId: null,
		parentContext: context,
		parentNode,
	}),
	addTo: ['root', 'damage', 'savingThrow'],
	cardGroup: () => 'effectRows',
	clickedOnCard: (node) => !appliesOnUse(node),
	forUser: (node) => node.recipient === 'self',
	needsTheCard: (node) => node.recipient !== 'self' || !!node.waitsForClick,
};
