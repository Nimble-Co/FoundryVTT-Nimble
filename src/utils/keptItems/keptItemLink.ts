import { SYSTEM_ID } from '#system';

/** The flag that links a Kept Item to the item and the Keep Item rule that gave it. */
export const KEPT_ITEM_FLAG = 'keptItem';

export const KEPT_ITEM_PATH = `flags.${SYSTEM_ID}.${KEPT_ITEM_FLAG}`;

export interface KeptItemLink {
	/** The id of the source item, on the same actor. */
	item: string;
	/** The id of the Keep Item rule on that item. */
	rule: string;
}

/** The link of a Kept Item, or null for an item that no Keep Item rule gave. */
export function keptItemLinkOf({
	flags,
}: {
	flags?: Record<string, Record<string, unknown> | undefined> | null;
}): KeptItemLink | null {
	const link = flags?.[SYSTEM_ID]?.[KEPT_ITEM_FLAG] as Partial<KeptItemLink> | undefined;
	if (typeof link?.item !== 'string' || typeof link.rule !== 'string') return null;
	return { item: link.item, rule: link.rule };
}

export function keptItemKey({ item, rule }: KeptItemLink): string {
	return `${item}.${rule}`;
}

/** The create options of a Kept Item. Only such a create keeps the link. */
export const KEPT_ITEM_CREATE = { [SYSTEM_ID]: { keptItem: true } } as const;

type ScopedOptions = Record<string, { keptItem?: unknown } | undefined>;

export function isKeptItemCreate(options: unknown): boolean {
	return (options as ScopedOptions | null)?.[SYSTEM_ID]?.keptItem === true;
}
