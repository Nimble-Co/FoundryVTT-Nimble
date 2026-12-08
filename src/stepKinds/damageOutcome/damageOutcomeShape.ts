import type { DamageOutcomeNode } from '#types/effectTree.js';
import type { StepShape } from '#types/stepKind.d.ts';
import localize from '#utils/localize.js';

/** Always under a damage step: it is the outcome of that step's roll. */
export const damageOutcomeShape: StepShape<DamageOutcomeNode> = {
	type: 'damageOutcome',
	label: () => localize('NIMBLE.activationEffects.damageOutcome'),
	create: (parentNode, context) => ({
		id: foundry.utils.randomID(),
		type: 'damageOutcome',
		outcome: context === 'passedSave' ? 'halfDamage' : 'fullDamage',
		parentContext: context as string,
		parentNode: parentNode as string,
	}),
	addTo: ['damage'],
	cardGroup: () => 'damage',
	clickedOnCard: () => false,
	forUser: () => false,
	needsTheCard: () => true,
};
