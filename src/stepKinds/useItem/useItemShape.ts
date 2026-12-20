import type { UseItemNode } from '#types/effectTree.js';
import type { StepShape } from '#types/stepKind.d.ts';
import localize from '#utils/localize.js';
import { showsOnCard } from '#utils/useItemStep/showsOnCard.js';

export const useItemShape: StepShape<UseItemNode> = {
	type: 'useItem',
	label: () => localize('NIMBLE.activationEffects.useItem'),
	create: (parentNode, context) => ({
		id: foundry.utils.randomID(),
		type: 'useItem',
		items: [],
		when: 'beforeCard',
		text: '',
		freeOf: [],
		noTempHp: false,
		notCurrentForm: false,
		copyIfNotOwned: false,
		parentContext: context,
		parentNode,
	}),
	addTo: ['root'],
	cardGroup: (node) => (showsOnCard(node) ? 'useItem' : null),
	clickedOnCard: (node) => node.when === 'button',
	forUser: () => true,
	needsTheCard: (node) => showsOnCard(node),
};
