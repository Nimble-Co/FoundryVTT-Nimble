import type { EndConditionsNode } from '#types/effectTree.js';
import type { StepActions } from '#types/stepKind.d.ts';
import { endConditionsFromCard, endedConditions } from '#utils/chat/endConditionsFromCard.js';
import localize from '#utils/localize.js';
import { endConditionsRow } from '#view/chat/components/endConditionsRow.js';

export const endConditionsActions: StepActions<EndConditionsNode> = {
	used: (card, node) => !!endedConditions(card, node.id),
	run: (card, node) => endConditionsFromCard(card, node),
	onUse: {
		applies: (node) => node.recipient === 'self',
		async apply(card, node) {
			if (Object.keys(endedConditions(card, node.id) ?? {}).length) return;
			await endConditionsFromCard(card, node);
		},
	},
	chipName: (node) =>
		endConditionsRow({
			node,
			ended: {},
			conditionNames: CONFIG.NIMBLE.conditions as Record<string, string>,
			canApply: false,
			hasRecipient: false,
			localize,
			format: localize,
		}).name,
};
