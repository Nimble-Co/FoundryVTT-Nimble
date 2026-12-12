type Sluggable = string & { slugify(options: { strict: boolean }): string };

/**
 * The Identifier an item gets from its name when its Identifier field is blank. Any character that
 * is not a letter or a digit, in any script, separates words; Foundry's slugify spells out accented
 * letters.
 */
export function identifierFromName(name: string): string {
	const spelled = name
		.replace(/['’]/g, '')
		.replace(/\+/g, ' plus ')
		.replace(/&/g, ' and ')
		.replace(/[^\p{L}\p{N}\s]/gu, ' ') as Sluggable;

	return spelled
		.slugify({ strict: false })
		.replace(/[^\p{L}\p{N}]+/gu, '-')
		.replace(/^-+|-+$/g, '');
}

/** The Identifier an item's stored value gives: the typed value, else the one from its name. */
export function itemIdentifier(stored: string | undefined | null, name: string): string {
	return stored?.trim() || identifierFromName(name);
}
