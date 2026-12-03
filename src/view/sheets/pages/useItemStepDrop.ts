import type { UseItemRef } from '#types/effectTree.d.ts';
import { droppedData } from '#utils/documents/droppedData.js';
import localize from '#utils/localize.js';

interface DroppedItem {
	uuid: string;
	name: string;
	img?: string | null;
	system?: { identifier?: string };
}

/**
 * The items of a Use an Item step with a dropped item added, by its identifier. Null when the drop
 * is not an item, the item is in the list already, or it has no identifier (with the reason).
 */
export async function itemsAfterDrop(
	items: readonly UseItemRef[],
	event: DragEvent,
): Promise<UseItemRef[] | null> {
	const data = droppedData(event.dataTransfer, 'Item');
	if (!data) return null;
	event.preventDefault();
	event.stopPropagation();
	const item = (await fromUuid(String(data.uuid) as never)) as DroppedItem | null;
	if (!item) return null;
	const identifier = item.system?.identifier;
	if (!identifier) {
		ui.notifications?.warn(
			localize('NIMBLE.activationEffects.useItemNode.noIdentifier', { name: item.name }),
		);
		return null;
	}
	if (items.some((each) => each.identifier === identifier)) return null;
	return [...items, { identifier, name: item.name, img: item.img ?? null, uuid: item.uuid }];
}
