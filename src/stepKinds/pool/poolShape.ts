import type { PoolNode } from '#types/effectTree.js';
import type { StepShape } from '#types/stepKind.d.ts';
import localize from '#utils/localize.js';

/** Runs on use, after the costs; the card only reports it. */
export const poolShape: StepShape<PoolNode> = {
	type: 'pool',
	label: () => localize('NIMBLE.activationEffects.pool'),
	create: (parentNode, context) => ({
		id: foundry.utils.randomID(),
		type: 'pool',
		poolType: 'dice',
		action: 'rollDie',
		poolIdentifier: '',
		value: 1,
		predicate: {},
		parentContext: context,
		parentNode,
	}),
	addTo: ['root'],
	cardGroup: () => 'pool',
	clickedOnCard: () => false,
	forUser: () => true,
	needsTheCard: () => false,
};
