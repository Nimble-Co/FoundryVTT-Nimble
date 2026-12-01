import type { CurrentForm } from './currentForm.js';
import {
	type StoredTokenSize,
	sameTokenSize,
	storedTokenSize,
	type TokenSize,
	tokenSizeOf,
} from './tokenSize.js';

interface SizedToken {
	_source: TokenSize & { flags: object };
}

interface NextTokenSize {
	size: TokenSize;
	stored: StoredTokenSize | null;
}

/**
 * The size that a token gets and what it then stores, or null when it is right. A token gets its own
 * size back only if it still has the size that its Form gave it.
 */
export function nextTokenSize(token: SizedToken, form: CurrentForm | null): NextTokenSize | null {
	const stored = storedTokenSize(token);
	if (!stored && !form) return null;
	if (stored && form && sameTokenSize(stored.given, form.tokenSize)) return null;

	const current = tokenSizeOf(token._source);
	const own = stored && sameTokenSize(current, stored.given) ? stored.own : current;
	return form
		? { size: form.tokenSize, stored: { own, given: form.tokenSize } }
		: { size: own, stored: null };
}
