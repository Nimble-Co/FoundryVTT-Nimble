import type { HealingNode } from '#types/effectTree.js';
import type { StepActions } from '#types/stepKind.d.ts';
import localize from '#utils/localize.js';

export const healingActions: StepActions<HealingNode> = {
	used: (card, node) => {
		const system = (card.system ?? {}) as { appliedHealing?: Record<string, unknown> };
		return !!system.appliedHealing?.[node.id];
	},
	async run(card, node, undo) {
		if (undo) return card.undoHealing?.(node.id);
		const total = Number(node.roll?.total ?? 0);
		return card.applyHealing?.(total, node.healingType, node.id, node.recipient);
	},
	chipName: (node) => {
		if (node.healingType === 'tempHealing')
			return localize('NIMBLE.chat.events.inlineUse.tempHpChip');
		if (node.healingType === 'setHp') return localize('NIMBLE.chat.setHp');
		return localize('NIMBLE.chat.healing');
	},
};
