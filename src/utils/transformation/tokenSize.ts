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
}

type Flags = Record<string, Record<string, unknown> | undefined>;

/** The flag of the system that has the `StoredTokenSize` of a token. */
export const FORM_SIZE_FLAG = 'formSize';

/** On a token update: a Form changes the size. Core sees a move, but it is not Movement. */
export const FORM_SIZE_OPTION = 'nimbleFormSize';

export function tokenSizeOf({ width, height, depth }: TokenSize): TokenSize {
	return { width, height, depth };
}

export function sameTokenSize(a: TokenSize, b: TokenSize): boolean {
	return a.width === b.width && a.height === b.height && a.depth === b.depth;
}

export function storedTokenSize(token: { _source: { flags: object } }): StoredTokenSize | null {
	const stored = (token._source.flags as Flags)[SYSTEM_ID]?.[FORM_SIZE_FLAG];
	return (stored as StoredTokenSize | undefined) ?? null;
}

/** The change that stores this on a token. Null leaves the token as it was before. */
export function storeTokenSize(
	token: { _source: { flags: object } },
	stored: StoredTokenSize | null,
): object {
	if (stored) return { [SYSTEM_ID]: { [FORM_SIZE_FLAG]: stored } };
	const gone = new foundry.data.operators.ForcedDeletion();
	const { length } = Object.keys((token._source.flags as Flags)[SYSTEM_ID] ?? {});
	return { [SYSTEM_ID]: length > 1 ? { [FORM_SIZE_FLAG]: gone } : gone };
}
