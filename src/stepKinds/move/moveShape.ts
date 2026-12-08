import type { MoveNode } from '#types/effectTree.js';
import type { StepShape } from '#types/stepKind.d.ts';
import localize from '#utils/localize.js';

/** A move is a Movement Offer that arms a token, not a button on the card. */
export const moveShape: StepShape<MoveNode> = {
	type: 'move',
	label: () => localize('NIMBLE.activationEffects.move'),
	create: (parentNode, context) => ({
		id: foundry.utils.randomID(),
		type: 'move',
		kind: 'free',
		recipient: 'self',
		distance: '@speed',
		distanceBySize: {},
		ignoreDifficultTerrain: false,
		direction: 'any',
		parentContext: context,
		parentNode,
	}),
	addTo: ['root', 'damage', 'savingThrow'],
	cardGroup: () => 'move',
	clickedOnCard: () => false,
	forUser: (node) => node.recipient === 'self',
	needsTheCard: () => true,
};
