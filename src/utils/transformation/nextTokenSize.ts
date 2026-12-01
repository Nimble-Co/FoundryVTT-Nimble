import type { CurrentForm } from './currentForm.js';
import { ownTokenSize } from './ownTokenSize.js';
import {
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

/** The size that a token gets and what it then stores, or null when it is right. */
export function nextTokenSize(
	token: SizedToken,
	form: CurrentForm | null,
	{ isNew = false } = {},
): NextTokenSize | null {
	const { _source: current, baseActor } = token;
	const stored = storedTokenSize(token);
	if (!stored && !form) return null;
	if (stored && form && sameTokenSize(stored.given, form.tokenSize)) return null;

	const own =
		stored && ownTokenSize(current, stored, baseActor?.prototypeToken.toObject() ?? current);
	if (!form) return own && { size: own, stored: null };
	return {
		size: form.tokenSize,
		stored: { own: own ?? (isNew ? null : tokenSizeOf(current)), given: form.tokenSize },
	};
}
