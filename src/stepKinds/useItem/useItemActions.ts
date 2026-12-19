import type { UseItemNode } from '#types/effectTree.js';
import type { StepActions } from '#types/stepKind.d.ts';
import { cardEventText } from '#utils/chat/cardEvents.js';
import { spellTiersText } from '#utils/useItemFree/spellsInTiers.js';
import { itemStepUsed, shownStepItems } from '#utils/useItemStep/useItemFromCard.js';

export const useItemActions: StepActions<UseItemNode> = {
	used: (card, node) => itemStepUsed(card as never, node.id),
	chipName: (node, card) =>
		node.spellTiers
			? cardEventText(spellTiersText(node.spellTiers))
			: shownStepItems(card, node)
					.map((item) => item.name)
					.join(', '),
};
