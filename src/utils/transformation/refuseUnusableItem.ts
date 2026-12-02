import type { FormHolder } from './currentForm.js';
import { refuseUnusable, type UsedItemOrStrike } from './refuseUnusable.js';

interface ItemHolder extends FormHolder {
	items?: { get(id: string): unknown } | null;
}

/** `refuseUnusable` for the actor's item with this id, such as the item of a dice spend. */
export function refuseUnusableItem(actor: ItemHolder | null | undefined, itemId: string): boolean {
	const item = (actor?.items?.get(itemId) ?? null) as UsedItemOrStrike;
	return refuseUnusable(actor, item);
}
