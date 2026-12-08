import type { ApplyEffectNode } from '#types/effectTree.js';
import type { StepShape } from '#types/stepKind.d.ts';
import localize from '#utils/localize.js';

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
	clickedOnCard: (node) => node.recipient !== 'self' || !!node.waitsForClick,
	forUser: (node) => node.recipient === 'self',
	needsTheCard: (node) => node.recipient !== 'self' || !!node.waitsForClick,
};
