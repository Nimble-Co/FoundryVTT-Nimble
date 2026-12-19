import { shownItemName } from './shownItemName.js';

/** The item's name as the current user sees it: the GM sees the real name, a player an unidentified object's unidentified name. */
export function userItemName(
	item: Parameters<typeof shownItemName>[0],
	userIsGm = game.user?.isGM === true,
): string {
	return userIsGm ? (item?.name ?? '') : shownItemName(item);
}
