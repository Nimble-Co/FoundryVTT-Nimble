import { currentForm, type FormEffect } from './currentForm.js';
import { type UsableItem, unusableReason } from './unusableReason.js';

interface ItemHolder {
	effects?: Iterable<FormEffect>;
	items: { contents: readonly unknown[] };
}

/** The ids of the actor's items that are Unusable now. Pool sync keeps their pools as they are. */
export function unusableItemIds(actor: ItemHolder): Set<string> {
	const holder = { effects: actor.effects ?? [] };
	if (!currentForm(holder)) return new Set();
	const ids = new Set<string>();
	for (const item of actor.items.contents as UsableItem[]) {
		if (item.id && unusableReason(holder, item)) ids.add(item.id);
	}
	return ids;
}
