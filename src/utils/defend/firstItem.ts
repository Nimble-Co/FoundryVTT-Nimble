import type { UseItemRef } from '#types/effectTree.d.ts';
import type { StepActor, StepItem } from '#types/useItemStep.d.ts';
import { userItemName } from '../documents/userItemName.js';
import localize from '../localize.js';
import { usableItemsOf } from '../useItemStep/pickStepItem.js';

const TEXT = 'NIMBLE.chat.defend';

/** An item that a Defend Option row uses first, with the effects that the item puts on the hero. */
export type FirstItem = StepItem & {
	effects?: Iterable<{ transfer?: boolean; system?: object | null }> | null;
};

/** The items of the row that the hero has and can use now. None when the row uses no item first. */
export function firstItemsOf(
	actor: StepActor,
	rule: { items?: readonly Pick<UseItemRef, 'identifier'>[] },
): FirstItem[] {
	return rule.items?.length ? (usableItemsOf(actor, rule.items) as FirstItem[]) : [];
}

/** The item starts a Form, which ends the Form the hero is in. */
export function givesActorTransform(item: FirstItem): boolean {
	return [...(item.effects ?? [])].some(
		(effect) => !!(effect.system as { transformation?: unknown } | null)?.transformation,
	);
}

/** The line that tells what the row uses before the Interpose and the Defend. */
export function firstItemNote(items: readonly FirstItem[]): string {
	if (items.length > 1) {
		return localize(`${TEXT}.firstItems`, {
			items: items.map((item) => userItemName(item)).join(', '),
		});
	}
	const [item] = items;
	if (!item) return '';
	return localize(givesActorTransform(item) ? `${TEXT}.firstForm` : `${TEXT}.firstItem`, {
		item: userItemName(item),
	});
}
