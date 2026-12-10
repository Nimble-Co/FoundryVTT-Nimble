import type { WoundNode } from '#types/effectTree.js';
import type { StepShape } from '#types/stepKind.d.ts';
import localize from '#utils/localize.js';

export const woundShape: StepShape<WoundNode> = {
	type: 'wound',
	label: () => localize('NIMBLE.activationEffects.wound'),
	create: (parentNode, context) => ({
		id: foundry.utils.randomID(),
		type: 'wound',
		amount: 1,
		recipient: 'targets',
		parentContext: context,
		parentNode,
	}),
	addTo: ['root', 'damage', 'savingThrow'],
	cardGroup: () => 'effectRows',
	clickedOnCard: (node) => node.recipient !== 'self',
	forUser: (node) => node.recipient === 'self',
	needsTheCard: (node) => node.recipient !== 'self',
};
