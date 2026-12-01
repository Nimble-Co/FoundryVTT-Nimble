import type { CurrentForm } from './currentForm.js';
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

/**
 * The size that a token gets and what it then stores, or null when it is right. A token gets its own
 * size back only if it still has the size that its Form gave it.
 */
export function nextTokenSize(
	token: SizedToken,
	form: CurrentForm | null,
	{ isNew = false } = {},
): NextTokenSize | null {
	const stored = storedTokenSize(token);
	if (!stored && !form) return null;
	if (stored && form && sameTokenSize(stored.given, form.tokenSize)) return null;

	const current = tokenSizeOf(token._source);
	let own = isNew ? null : current;
	if (stored) own = sameTokenSize(current, stored.given) ? stored.own : current;
	if (form) return { size: form.tokenSize, stored: { own, given: form.tokenSize } };
	return {
		size: own ?? tokenSizeOf(token.baseActor?.prototypeToken.toObject() ?? current),
		stored: null,
	};
}
