import { SYSTEM_ID } from '#system';
import type { UseItemNode } from '#types/effectTree.d.ts';
import type { PreparedUse } from '#types/preparedUse.d.ts';
import type { StepSource } from '#types/useItemStep.d.ts';
import localize from '../localize.js';
import { pickStepItem } from './pickStepItem.js';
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

type StepActor = NonNullable<StepSource['actor']> & {
	prepareItemUse?(id: string, options: object): Promise<PreparedUse | null>;
};

const flagsOf = (card: StepCard) => (card.flags?.[SYSTEM_ID] ?? {}) as CardFlags;

/** Whether the button of the step on this card was used. */
export function itemStepUsed(card: StepCard, nodeId: string): boolean {
	return flagsOf(card)[USED_FLAG]?.[nodeId] === true;
}

function cardSource(card: StepCard): (StepSource & { actor: StepActor | null }) | null {
	const uuid = flagsOf(card).itemUuid;
	const item = uuid ? (fromUuidSync(uuid as never, { strict: false }) as StepSource | null) : null;
	return item ? { uuid: item.uuid, name: item.name, actor: item.actor as StepActor | null } : null;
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
	let used = false;
	const options = stepUseOptions(source, node, chain, {
		...(freeOfAction && card.id ? { host: { cardId: card.id } } : {}),
		spendsAction: !freeOfAction,
		onUsed: () => {
			used = true;
		},
	});
	const use = await source.actor.prepareItemUse(item.id, options);
	if (!use || itemStepUsed(card, node.id)) return false;
	await use.finish();
	if (used) await card.update({ [`flags.${SYSTEM_ID}.${USED_FLAG}.${node.id}`]: true });
	return used;
}
