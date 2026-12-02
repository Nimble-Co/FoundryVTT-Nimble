import { currentForm, type FormHolder } from './currentForm.js';
import { type UsableItem, unusableReason } from './unusableReason.js';

interface ItemHolder extends FormHolder {
	items: { contents: readonly unknown[] };
}

/** The ids of the actor's items that are Unusable now. Pool sync keeps their pools as they are. */
export function unusableItemIds(actor: ItemHolder): Set<string> {
	if (!currentForm(actor)) return new Set();
	const ids = new Set<string>();
	for (const item of actor.items.contents as UsableItem[]) {
		if (item.id && unusableReason(actor, item)) ids.add(item.id);
	}
	return ids;
}
