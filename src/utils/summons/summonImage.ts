// Prefix and escape homebrew identifiers so they always occupy one Foundry flag key.
export function summonImageKey(identifier: string): string {
	return `id-${encodeURIComponent(identifier).replaceAll('.', '%2E')}`;
}

export function summonImageOf(images: unknown, identifier: string): string | undefined {
	if (!identifier || !images || typeof images !== 'object') return undefined;
	const image = (images as Record<string, unknown>)[summonImageKey(identifier)];
	return typeof image === 'string' && image ? image : undefined;
}
