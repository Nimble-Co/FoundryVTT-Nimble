import { type StoredTokenSize, type TokenSize, tokenSizeOf } from './tokenSize.js';

/**
 * The size that a token has without its Form. A width and height, or a depth, that the GM set during
 * the Form stays. `usual` is the size of the prototype token.
 */
export function ownTokenSize(
	current: TokenSize,
	{ own, given }: StoredTokenSize,
	usual: TokenSize,
): TokenSize {
	const before = own ?? usual;
	const sameSpace = current.width === given.width && current.height === given.height;
	return {
		...tokenSizeOf(sameSpace ? before : current),
		depth: current.depth === given.depth ? before.depth : current.depth,
	};
}
