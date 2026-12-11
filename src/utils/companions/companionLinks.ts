import { SYSTEM_ID } from '#system';

export const COMPANION_LINKS_FLAG = 'companions';

/** The flag path a hero keeps its companion links at. */
export const COMPANION_LINKS_PATH = `flags.${SYSTEM_ID}.${COMPANION_LINKS_FLAG}`;

interface FlagHolder {
	getFlag?(scope: string, key: string): unknown;
}

/**
 * The actors a hero keeps as companions, as uuids.
 *
 * The link lives on the hero and only on the hero, so unlinking is removing an entry and the world
 * actor is never touched: no back-pointer can be left behind on a creature the hero no longer has.
 */
export function companionLinksOf(actor: FlagHolder | null | undefined): string[] {
	const stored = actor?.getFlag?.(SYSTEM_ID, COMPANION_LINKS_FLAG);
	if (!Array.isArray(stored)) return [];
	return stored.filter((uuid): uuid is string => typeof uuid === 'string' && uuid !== '');
}

/** The links a hero has after adding one, with no duplicates. */
export function withCompanionLink(links: string[], uuid: string): string[] {
	return links.includes(uuid) ? links : [...links, uuid];
}

/** The links a hero has after unlinking one. */
export function withoutCompanionLink(links: string[], uuid: string): string[] {
	return links.filter((entry) => entry !== uuid);
}
