import { SYSTEM_ID } from '#system';

/** The size of a token or a prototype token, in spaces. */
export interface TokenSize {
	width: number;
	height: number;
	depth: number;
}

/** Where a token is, with its size. Its shape belongs to the grid of its scene, so it stays. */
export interface TokenPlace extends TokenSize {
	x: number;
	y: number;
	shape: number;
}

/** What a token stores while it has the size of a Form. */
export interface StoredTokenSize {
	/** Null for a token made during the Form: then the size of the prototype token. */
	own: TokenSize | null;
	/** The size that the Form gave it. */
	given: TokenSize;
	/**
	 * Where the token was before the Form, and where the Form put it. A token that is still there goes
	 * back to its own place, also in a part of its space that the centre rule does not give.
	 */
	places?: { own: Point; given: Point };
}

export interface Point {
	x: number;
	y: number;
}

type Flags = Record<string, Record<string, unknown> | undefined>;

/** The flag of the system that has the `StoredTokenSize` of a token. */
export const ACTOR_TRANSFORM_SIZE_FLAG = 'formSize';

/** On a token update: a Form changes the size. Core sees a move, but it is not Movement. */
export const ACTOR_TRANSFORM_SIZE_OPTION = 'nimbleActorTransformSize';

export function tokenSizeOf({ width, height, depth }: TokenSize): TokenSize {
	return { width, height, depth };
}

export function sameTokenSize(a: TokenSize, b: TokenSize): boolean {
	return a.width === b.width && a.height === b.height && a.depth === b.depth;
}

export function storedTokenSize(token: { _source: { flags: object } }): StoredTokenSize | null {
	const stored = (token._source.flags as Flags)[SYSTEM_ID]?.[ACTOR_TRANSFORM_SIZE_FLAG];
	return (stored as StoredTokenSize | undefined) ?? null;
}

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
	const sameBase = current.width === given.width && current.height === given.height;
	return {
		...tokenSizeOf(sameBase ? before : current),
		depth: current.depth === given.depth ? before.depth : current.depth,
	};
}

/** The change of the flags of a token that stores this. Null leaves the flags as they were before. */
export function tokenSizeFlags(
	token: { _source: { flags: object } },
	stored: StoredTokenSize | null,
): object {
	if (stored) return { [SYSTEM_ID]: { [ACTOR_TRANSFORM_SIZE_FLAG]: stored } };
	const gone = new foundry.data.operators.ForcedDeletion();
	const { length } = Object.keys((token._source.flags as Flags)[SYSTEM_ID] ?? {});
	return { [SYSTEM_ID]: length > 1 ? { [ACTOR_TRANSFORM_SIZE_FLAG]: gone } : gone };
}
