import type { FreeUseHost } from '#types/cardEvent.d.ts';
import type { UseItemNode } from '#types/effectTree.d.ts';
import type { StepSource } from '#types/useItemStep.d.ts';
import { shownItemName } from '#utils/documents/shownItemName.js';

interface StepUseExtras {
	/** Where the line of the use goes, when its card would have nothing to click. */
	host?: FreeUseHost;
	/** The use spends its own actions, as a button that is not free of the action does. */
	spendsAction?: boolean;
}

/** The options of a use that a Use an Item step starts, and whether that use happened. */
export function stepUseOptions(
	source: StepSource,
	node: Pick<UseItemNode, 'freeOf' | 'noTempHp'> & Partial<Pick<UseItemNode, 'spellTiers'>>,
	chain: readonly string[],
	{ host, spendsAction }: StepUseExtras = {},
) {
	let happened = false;
	const options = {
		free: {
			of: [...node.freeOf],
			reason: { key: 'NIMBLE.useItemStep.reason', data: { feature: shownItemName(source) } },
			...(host ? { host } : {}),
			...(spendsAction ? { spendsAction: true } : {}),
			...(node.noTempHp ? { noTempHp: true } : {}),
			...(node.spellTiers ? { highestTier: node.spellTiers.highest } : {}),
		},
		useChain: [...chain],
		onUsed: () => {
			happened = true;
		},
	};
	return { options, used: () => happened };
}
