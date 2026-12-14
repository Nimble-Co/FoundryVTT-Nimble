import type { UseItemNode } from '#types/effectTree.js';
import type { StepActions } from '#types/stepKind.d.ts';
import { cardEventText } from '#utils/chat/cardEvents.js';
import { spellTiersText } from '#utils/useItemFree/spellsInTiers.js';
import { itemStepUsed } from '#utils/useItemStep/useItemFromCard.js';

export const useItemActions: StepActions<UseItemNode> = {
	used: (card, node) => itemStepUsed(card as never, node.id),
	chipName: (node) =>
		node.spellTiers
			? cardEventText(spellTiersText(node.spellTiers))
			: node.items.map((item) => item.name).join(', '),
};
