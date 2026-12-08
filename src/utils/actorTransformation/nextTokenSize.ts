import type { CurrentActorTransform } from './currentActorTransform.js';
import {
	ownTokenSize,
	type StoredTokenSize,
	sameTokenSize,
	storedTokenSize,
	type TokenSize,
	tokenSizeOf,
} from './tokenSize.js';

export interface SizedToken {
	_source: TokenSize & { flags: object };
	baseActor: { prototypeToken: { toObject(): TokenSize } } | null;
}

interface NextTokenSize {
	size: TokenSize;
	stored: StoredTokenSize | null;
}

/** The size that a token gets and what it then stores, or null when it is right. A Form that keeps the size gives none. */
export function nextTokenSize(
	token: SizedToken,
	form: CurrentActorTransform | null,
	{ isNew = false } = {},
): NextTokenSize | null {
	const { _source: current, baseActor } = token;
	const stored = storedTokenSize(token);
	const given = form?.tokenSize ?? null;
	if (!stored && !given) return null;
	if (stored && given && sameTokenSize(stored.given, given)) return null;

	const own =
		stored && ownTokenSize(current, stored, baseActor?.prototypeToken.toObject() ?? current);
	if (!given) return own && { size: own, stored: null };
	return {
		size: given,
		stored: { own: own ?? (isNew ? null : tokenSizeOf(current)), given },
	};
}
