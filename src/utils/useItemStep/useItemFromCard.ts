import { SYSTEM_ID } from '#system';
import type { UseItemNode, UseItemRef } from '#types/effectTree.d.ts';
import type { StepSource } from '#types/useItemStep.d.ts';
import { isInlineUse } from '#utils/chat/inlineUses.js';
import { shownItemName } from '#utils/documents/shownItemName.js';
import localize from '#utils/localize.js';
import { pickStepItem } from './pickStepItem.js';
import { prepareStepItemUse } from './spellCopy.js';
import { stepUseOptions } from './stepUseOptions.js';

const USED_FLAG = 'usedItemSteps';

interface StepCard {
	id?: string | null;
	author?: { id?: string | null } | null;
	flags?: Record<string, unknown>;
	update(data: Record<string, unknown>): Promise<unknown>;
}

interface CardFlags {
	itemUuid?: string;
	useChain?: string[];
	[USED_FLAG]?: Record<string, boolean>;
}

const flagsOf = (card: StepCard | null | undefined) =>
	(card?.flags?.[SYSTEM_ID] ?? {}) as CardFlags;

/** Whether the button of the step on this card was used. */
export function itemStepUsed(card: StepCard, nodeId: string): boolean {
	return flagsOf(card)[USED_FLAG]?.[nodeId] === true;
}

function cardSource(card: StepCard | null | undefined): StepSource | null {
	const uuid = flagsOf(card).itemUuid;
	const item = uuid ? (fromUuidSync(uuid as never, { strict: false }) as StepSource | null) : null;
	if (!item) return null;
	const { uuid: itemUuid, name, type, system, actor } = item;
	return { uuid: itemUuid, name, type, system, actor };
}

/**
 * The items of the step as its card shows them. One that is unidentified on the actor has its
 * unidentified name, and no link to the real item.
 */
export function shownStepItems(
	card: unknown,
	node: Pick<UseItemNode, 'items'>,
): Pick<UseItemRef, 'name' | 'uuid'>[] {
	const own = [...(cardSource(card as StepCard | null | undefined)?.actor?.items ?? [])];
	return node.items.map(({ identifier, name, uuid }) => {
		const item = own.find((each) => each.system?.identifier === identifier);
		const shown = shownItemName(item);
		return item && shown !== item.name ? { name: shown, uuid: null } : { name, uuid };
	});
}

/**
 * The click on the Use an Item button of a card: the owner of the card or a GM uses the item, once.
 * It checks the item and its costs again. A cancel leaves the button. True when the item was used.
 */
export async function useItemFromCard(card: StepCard, node: UseItemNode): Promise<boolean> {
	const user = game.user;
	if (!user?.isGM && card.author?.id !== user?.id) return false;
	if (itemStepUsed(card, node.id)) {
		ui.notifications?.warn(localize('NIMBLE.useItemStep.card.usedAlready'));
		return false;
	}
	const source = cardSource(card);
	if (!source?.actor?.prepareItemUse) return false;
	const chain = [...(flagsOf(card).useChain ?? []), source.uuid];
	const item = await pickStepItem(source, node, chain);
	if (!item) return false;

	const freeOfAction = node.freeOf.includes('action');
	const onHost = freeOfAction || isInlineUse(card);
	const { options, used } = stepUseOptions(source, node, chain, {
		...(onHost && card.id ? { host: { cardId: card.id } } : {}),
		spendsAction: !freeOfAction,
	});
	const use = await prepareStepItemUse(source.actor, item, options);
	if (!use || itemStepUsed(card, node.id)) return false;
	await use.finish();
	if (!used()) return false;
	await card.update({ [`flags.${SYSTEM_ID}.${USED_FLAG}.${node.id}`]: true });
	return true;
}
