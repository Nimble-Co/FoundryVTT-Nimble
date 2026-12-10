import type { ApplyEffectNode } from '#types/effectTree.js';
import type { StepActions } from '#types/stepKind.d.ts';
import {
	appliedEffects,
	applyEffectFromCard,
	applyEffectSource,
} from '#utils/chat/applyEffectFromCard.js';
import { NIMBLE_EFFECT_TYPE } from '../../models/activeEffect/nimbleEffectChoices.js';

export const applyEffectActions: StepActions<ApplyEffectNode> = {
	used: (card, node) => (appliedEffects(card, node.id)?.length ?? 0) > 0,
	run: async (card, node) => {
		await applyEffectFromCard(card, node);
	},
	onUse: {
		applies: (node) => node.recipient === 'self' && !node.waitsForClick,
		async apply(card, node) {
			if (appliedEffects(card, node.id)?.length) return;
			await applyEffectFromCard(card, node);
		},
	},
	chipName: (node, card) => applyEffectSource(card as never, node)?.name ?? '',
	/** The step gets a new effect on the item, which stays on the item (`transfer: false`). */
	async onAdd(node, item) {
		const [effect] =
			((await item.createEmbeddedDocuments('ActiveEffect', [
				{ name: item.name, img: item.img, type: NIMBLE_EFFECT_TYPE, transfer: false },
			] as never)) as unknown as { id: string }[] | undefined) ?? [];
		node.effectId = effect?.id ?? null;
	},
};
