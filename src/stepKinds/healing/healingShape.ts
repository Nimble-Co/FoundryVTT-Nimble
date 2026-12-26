import type { HealingNode } from '#types/effectTree.js';
import type { StepShape } from '#types/stepKind.d.ts';
import localize from '#utils/localize.js';
import { healsTheUser } from './healsTheUser.ts';

export const healingShape: StepShape<HealingNode> = {
	type: 'healing',
	label: () => localize('NIMBLE.activationEffects.healing'),
	create: (parentNode, context) => ({
		id: foundry.utils.randomID(),
		type: 'healing',
		healingType: 'healing',
		formula: '',
		parentContext: context,
		parentNode,
	}),
	addTo: ['root', 'damage', 'savingThrow'],
	cardGroup: () => 'healing',
	clickedOnCard: () => true,
	forUser: healsTheUser,
	needsTheCard: () => true,
};
