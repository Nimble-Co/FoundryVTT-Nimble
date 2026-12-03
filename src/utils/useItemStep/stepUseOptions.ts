import type { FreeUseHost } from '#types/cardEvent.d.ts';
import type { UseItemNode } from '#types/effectTree.d.ts';
import type { StepSource } from '#types/useItemStep.d.ts';

interface StepUseExtras {
	/** Where the line of the use goes, when its card would have nothing to click. */
	host?: FreeUseHost;
	/** The use spends its own actions, as a button that is not free of the action does. */
	spendsAction?: boolean;
	onUsed(): void;
}

/** The options of a use that a Use an Item step starts. */
export function stepUseOptions(
	source: StepSource,
	node: UseItemNode,
	chain: readonly string[],
	{ host, spendsAction, onUsed }: StepUseExtras,
) {
	return {
		free: {
			of: [...node.freeOf],
			reason: { key: 'NIMBLE.useItemStep.reason', data: { feature: source.name } },
			...(host ? { host } : {}),
			...(spendsAction ? { spendsAction: true } : {}),
		},
		useChain: [...chain],
		...(node.noTempHp ? { noTempHp: true } : {}),
		onUsed,
	};
}
