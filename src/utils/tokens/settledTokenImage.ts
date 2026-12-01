interface ImageToken {
	_source: { texture: { src: string } };
	overrides: { texture?: { src?: string } };
}

/**
 * The image of a token after its animation. While a token animates to another image, core keeps
 * the one before in `texture.src`.
 */
export function settledTokenImage({ _source, overrides }: ImageToken): string {
	return overrides.texture?.src ?? _source.texture.src;
}
