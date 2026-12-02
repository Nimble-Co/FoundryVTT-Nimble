import type { FormHolder } from '../transformation/currentForm.js';
import type { FormPart } from '../transformation/formPart.js';
import { unusableReason } from '../transformation/unusableReason.js';

interface ActionItem extends Pick<FormPart, 'flags'> {
	id?: string | null;
	type?: string;
	system?: { subtype?: string } | null;
}

interface ActionHolder<Item extends ActionItem> extends FormHolder {
	items?: { contents?: Item[] } | Item[];
}

/** The monster actions that the actor can use now in a group attack. */
export function groupAttackActions<Item extends ActionItem>(
	actor: ActionHolder<Item> | null,
): Item[] {
	if (!actor?.items) return [];
	const items = Array.isArray(actor.items) ? actor.items : actor.items.contents;
	if (!Array.isArray(items)) return [];
	return items.filter(
		(item) =>
			item?.type === 'monsterFeature' &&
			item?.system?.subtype === 'action' &&
			!!item.id &&
			!unusableReason(actor, item),
	);
}
