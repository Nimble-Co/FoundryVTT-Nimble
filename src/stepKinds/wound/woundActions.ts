import type { WoundNode } from '#types/effectTree.js';
import type { StepActions } from '#types/stepKind.d.ts';
import { appliedWounds, giveWoundsFromCard } from '#utils/chat/woundFromCard.js';
import localize from '#utils/localize.js';
import { woundRow } from '#view/chat/components/woundRow.js';

export const woundActions: StepActions<WoundNode> = {
	used: (card, node) => !!appliedWounds(card, node.id),
	run: (card, node) => giveWoundsFromCard(card, node),
	onUse: {
		applies: (node) => node.recipient === 'self',
		async apply(card, node) {
			if (Object.keys(appliedWounds(card, node.id) ?? {}).length) return;
			await giveWoundsFromCard(card, node);
		},
	},
	chipName: (node) =>
		woundRow({
			node,
			applied: {},
			canApply: false,
			hasRecipient: false,
			localize,
			format: localize,
		}).name,
};
