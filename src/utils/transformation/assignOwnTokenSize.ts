import { SYSTEM_ID } from '#system';
import { ownTokenSize } from './ownTokenSize.js';
import { FORM_SIZE_FLAG, type StoredTokenSize, type TokenSize } from './tokenSize.js';

export interface AssignedToken extends TokenSize {
	flags?: Record<string, Record<string, unknown> | undefined>;
}

/**
 * "Assign Token" of core makes a prototype token from all the data of a token. During a Form, it gets
 * the size that the token has without the Form, as it gets the token's own art.
 */
export function assignOwnTokenSize(assigned: AssignedToken, usual: TokenSize): void {
	const { [SYSTEM_ID]: ours, ...flags } = assigned.flags ?? {};
	const { [FORM_SIZE_FLAG]: stored, ...kept } = ours ?? {};
	if (!stored) return;
	Object.assign(assigned, ownTokenSize(assigned, stored as StoredTokenSize, usual));
	assigned.flags = Object.keys(kept).length ? { ...flags, [SYSTEM_ID]: kept } : flags;
}
