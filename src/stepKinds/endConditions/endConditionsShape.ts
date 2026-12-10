import type { EndConditionsNode } from '#types/effectTree.js';
import type { StepShape } from '#types/stepKind.d.ts';
import localize from '#utils/localize.js';

export const endConditionsShape: StepShape<EndConditionsNode> = {
	type: 'endConditions',
	label: () => localize('NIMBLE.activationEffects.endConditions'),
	create: (parentNode, context) => ({
		id: foundry.utils.randomID(),
		type: 'endConditions',
		recipient: 'self',
		which: 'negative',
		conditions: [],
		parentContext: context,
		parentNode,
	}),
	addTo: ['root', 'damage', 'savingThrow'],
	cardGroup: () => 'effectRows',
	clickedOnCard: (node) => node.recipient !== 'self',
	forUser: (node) => node.recipient === 'self',
	needsTheCard: (node) => node.recipient !== 'self',
};
