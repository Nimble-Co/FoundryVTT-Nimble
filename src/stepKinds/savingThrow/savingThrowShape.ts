import type { SavingThrowNode } from '#types/effectTree.js';
import type { StepShape } from '#types/stepKind.d.ts';

export const savingThrowShape: StepShape<SavingThrowNode> = {
	type: 'savingThrow',
	label: () => CONFIG.NIMBLE.saves.save,
	create: (parentNode, context) => ({
		id: foundry.utils.randomID(),
		type: 'savingThrow',
		savingThrowType: 'strength',
		sharedRolls: [],
		on: {},
		parentContext: context,
		parentNode,
	}),
	addTo: ['root', 'damage'],
	children: { outcomes: true, lists: { sharedRolls: ['damage'] } },
	cardGroup: () => 'save',
	clickedOnCard: () => true,
	forUser: () => false,
	needsTheCard: () => true,
};
