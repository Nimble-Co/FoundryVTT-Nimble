import type { TextNode } from '#types/effectTree.js';
import type { StepShape } from '#types/stepKind.d.ts';
import localize from '#utils/localize.js';

/** Text on the card. It has no recipient: the player of the use reads it. */
export const noteShape: StepShape<TextNode> = {
	type: 'note',
	label: () => localize('NIMBLE.activationEffects.note'),
	create: (parentNode, context) => ({
		id: foundry.utils.randomID(),
		type: 'note',
		noteType: 'general',
		text: '',
		parentContext: context,
		parentNode,
	}),
	addTo: ['damage', 'savingThrow'],
	cardGroup: () => 'notes',
	clickedOnCard: () => false,
	forUser: () => true,
	needsTheCard: (node) => !!node.text?.trim(),
};
