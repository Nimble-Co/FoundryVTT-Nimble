import type { SummonCreatureNode } from '#types/effectTree.js';
import type { StepShape } from '#types/stepKind.d.ts';
import localize from '#utils/localize.js';

/** A card button that brings in the creatures of a Summon rule on the same item. */
export const summonCreatureShape: StepShape<SummonCreatureNode> = {
	type: 'summonCreature',
	label: () => localize('NIMBLE.activationEffects.summonCreature'),
	create: (parentNode, context) => ({
		id: foundry.utils.randomID(),
		type: 'summonCreature',
		summonIdentifier: '',
		count: '',
		text: '',
		parentContext: context,
		parentNode,
	}),
	addTo: ['root'],
	cardGroup: () => 'effectRows',
	clickedOnCard: () => true,
	forUser: () => true,
	needsTheCard: () => true,
};
