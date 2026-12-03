import type { UseItemNode } from '#types/effectTree.d.ts';
import type { StepItem, StepSource } from '#types/useItemStep.d.ts';
import localize from '#utils/localize.js';
import { unusableReason } from '#utils/transformation/unusableReason.js';
import { openStepItemWindow } from './openStepItemWindow.js';

export const useItemStepDependencies = {
	chooseStepItem: openStepItemWindow as (
		item: StepSource,
		items: StepItem[],
	) => Promise<StepItem | null>,
};

function warn(key: string, data: Record<string, string>): null {
	ui.notifications?.warn(localize(key, data));
	return null;
}

function usableItems(source: StepSource, node: UseItemNode): StepItem[] {
	const actor = source.actor;
	if (!actor) return [];
	const own = [...(actor.items ?? [])];
	return node.items.flatMap(({ identifier }) => {
		const item = own.find((each) => each.system?.identifier === identifier);
		return item && !unusableReason(actor, item as never) ? [item] : [];
	});
}

/**
 * The item of the actor that the step uses: the only one it has and can use, or the one the player
 * picks. Null, with the reason, when it has none, the player closes the choice, or the item is already
 * in the chain of uses.
 */
export async function pickStepItem(
	source: StepSource,
	node: UseItemNode,
	chain: readonly string[],
): Promise<StepItem | null> {
	const items = usableItems(source, node);
	if (items.length < 1) return warn('NIMBLE.useItemStep.noItems', { item: source.name });
	const picked =
		items.length === 1 ? items[0] : await useItemStepDependencies.chooseStepItem(source, items);
	if (!picked) return null;
	if (chain.includes(picked.uuid)) {
		return warn('NIMBLE.useItemStep.chain', { item: source.name, other: picked.name });
	}
	return picked;
}
