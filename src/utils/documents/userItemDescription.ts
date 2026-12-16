import { rawDescriptionOf } from '#view/actorSheets/shared/itemFields.ts';

/** The item's description HTML as the user sees it: a player reads an unidentified object's unidentified text, never its public text. */
export function userItemDescription(
	item: { type?: string; system: object },
	userIsGm = game.user?.isGM === true,
): string {
	const { identified, description } = item.system as {
		identified?: boolean;
		description?: { unidentified?: string };
	};
	if (item.type === 'object' && identified === false && !userIsGm) {
		return description?.unidentified ?? '';
	}
	return rawDescriptionOf(item);
}
