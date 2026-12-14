import type { UseItemNode, UseItemRef } from '#types/effectTree.d.ts';
import type { StepActor, StepItem, StepSource } from '#types/useItemStep.d.ts';
import { givesCurrentActorTransform } from '#utils/actorTransformation/currentActorTransform.js';
import localize from '#utils/localize.js';
import { openStepItemWindow } from './openStepItemWindow.js';
import { spellCopyOf, spellCopyRef } from './spellCopy.js';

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

type StepRef = Pick<UseItemRef, 'identifier'> & Partial<UseItemRef>;

/**
 * The items of the actor with these identifiers that it can use now, in the order of `refs`. With
 * `notCurrentForm`, not the item that gave the actor's current Form. With `copyIfNotOwned`, a spell
 * that the actor does not have is a placeholder of its copy.
 */
export function usableItemsOf(
	actor: StepActor | null | undefined,
	refs: readonly StepRef[],
	{ notCurrentForm = false, copyIfNotOwned = false } = {},
): StepItem[] {
	if (!actor) return [];
	const own = [...(actor.items ?? [])];
	return refs.flatMap((ref) => {
		const { identifier } = ref;
		if (notCurrentForm && givesCurrentActorTransform(actor as never, identifier)) return [];
		const item = own.find((each) => each.system?.identifier === identifier);
		if (item) return item.unusable ? [] : [item];
		const copy = copyIfNotOwned
			? spellCopyRef({ name: '', img: null, uuid: null, ...ref, identifier })
			: null;
		return copy ? [copy] : [];
	});
}

/**
 * The item of the actor that the step uses: the only one it has and can use, or the one the player
 * picks. Null, with the reason, when it has none, the player closes the choice, or the item is already
 * in the chain of uses.
 */
export async function pickStepItem(
	source: StepSource,
	node: Pick<UseItemNode, 'items' | 'notCurrentForm' | 'copyIfNotOwned'>,
	chain: readonly string[],
): Promise<StepItem | null> {
	const items = usableItemsOf(source.actor, node.items, {
		notCurrentForm: !!node.notCurrentForm,
		copyIfNotOwned: !!node.copyIfNotOwned,
	});
	if (items.length < 1) return warn('NIMBLE.useItemStep.noItems', { item: source.name });
	const picked =
		items.length === 1 ? items[0] : await useItemStepDependencies.chooseStepItem(source, items);
	if (!picked) return null;
	if (chain.includes(picked.uuid)) {
		return warn('NIMBLE.useItemStep.chain', { item: source.name, other: picked.name });
	}
	if (!picked.copyOf || !source.actor) return picked;
	return (
		(await spellCopyOf(source.actor, picked.copyOf)) ??
		warn('NIMBLE.useItemStep.noItems', { item: source.name })
	);
}
