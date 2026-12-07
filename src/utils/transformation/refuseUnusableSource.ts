import type { FormHolder } from './currentForm.js';
import { refuseUnusable, type UsedItemOrStrike } from './refuseUnusable.js';

type SourceItem = Exclude<UsedItemOrStrike, null | string> & { actor?: FormHolder | null };

/** `refuseUnusable` for the item at this uuid, such as the feature of a line or a row on an older card. */
export function refuseUnusableSource(itemUuid: string | null | undefined): boolean {
	if (!itemUuid) return false;
	const item = fromUuidSync(itemUuid as never) as SourceItem | null;
	return !!item && refuseUnusable(item.actor, item);
}
