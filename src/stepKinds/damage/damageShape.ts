import type { DamageNode } from '#types/effectTree.js';
import type { StepShape } from '#types/stepKind.d.ts';
import localize from '#utils/localize.js';
import { damageOutcomeShape } from '../damageOutcome/damageOutcomeShape.js';

function create(parentNode: string | null, context: string | null): DamageNode {
	const id = foundry.utils.randomID();
	const node: DamageNode = {
		id,
		type: 'damage',
		damageType: 'bludgeoning',
		formula: '',
		parentContext: context,
		parentNode,
	};

	if (!parentNode) {
		node.on = { hit: [damageOutcomeShape.create(id, 'hit')] };
		node.canCrit = true;
		node.canMiss = true;
	}

	if (context === 'sharedRolls') {
		node.on = {
			...node.on,
			failedSave: [damageOutcomeShape.create(id, 'failedSave')],
			passedSave: [damageOutcomeShape.create(id, 'passedSave')],
		};
	}

	return node;
}

export const damageShape: StepShape<DamageNode> = {
	type: 'damage',
	label: () => localize('NIMBLE.activationEffects.damage'),
	create,
	addTo: ['root', 'damage', 'savingThrow'],
	children: { outcomes: true },
	cardGroup: () => 'damage',
	clickedOnCard: () => true,
	forUser: () => false,
	needsTheCard: () => true,
};
