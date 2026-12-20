import { SYSTEM_ID } from '#system';

/** The flag that links a Granted Spell to the item and the Grant Spells rule that gave it. */
export const GRANTED_SPELL_FLAG = 'grantedSpell';

export const GRANTED_SPELL_PATH = `flags.${SYSTEM_ID}.${GRANTED_SPELL_FLAG}`;

export interface GrantedSpellLink {
	/** The id of the source item, on the same actor. */
	item: string;
	/** The id of the Grant Spells rule on that item. */
	rule: string;
	/** A Granted Spell that the creation or level-up window gave stays: the system never deletes it. */
	stays?: true;
}

/** The link of a Granted Spell, or null for a spell that no grant gave. */
export function grantedSpellLinkOf({
	flags,
}: {
	flags?: Record<string, Record<string, unknown> | undefined> | null;
}): GrantedSpellLink | null {
	const link = flags?.[SYSTEM_ID]?.[GRANTED_SPELL_FLAG] as Partial<GrantedSpellLink> | undefined;
	if (typeof link?.item !== 'string' || typeof link.rule !== 'string') return null;
	return { item: link.item, rule: link.rule, ...(link.stays === true ? { stays: true } : {}) };
}

export function grantKey({ item, rule }: GrantedSpellLink): string {
	return `${item}.${rule}`;
}

/** The create options of a Granted Spell. Only such a create keeps the link. */
export const GRANTED_SPELL_CREATE = { [SYSTEM_ID]: { grantedSpell: true } } as const;

type ScopedOptions = Record<string, { grantedSpell?: unknown } | undefined>;

export function isGrantedSpellCreate(options: unknown): boolean {
	return (options as ScopedOptions | null)?.[SYSTEM_ID]?.grantedSpell === true;
}
