import { CARD_REQUEST_GRANTED_HOOK, CARD_REQUEST_REJECTED_HOOK } from '../chat/cardOperations.js';
import {
	releaseInterposeClaimRequest,
	requestInterposeClaim,
} from '../incomingReactions/incomingAttackReactions.js';

export type ClaimAnswer = 'granted' | 'refused' | 'noAnswer';

/** How long the window waits for the GM to answer a claim, in ms. */
const CLAIM_WAIT = 5000;

interface Answer {
	messageId?: unknown;
	entryId?: unknown;
}

/**
 * Ask the GM to hold this Interpose for the hero, before the hero pays or starts anything for
 * it. With no answer in time, the claim is given back.
 */
export async function claimInterpose(messageId: string, entryId: string): Promise<ClaimAnswer> {
	let settle: (answer: ClaimAnswer) => void = () => {};
	const answer = new Promise<ClaimAnswer>((resolve) => {
		settle = resolve;
	});
	const ours = (payload: Answer | null | undefined) =>
		payload?.messageId === messageId && payload?.entryId === entryId;
	const hooks = Hooks as unknown as {
		on(hook: string, fn: (payload: Answer) => void): number;
		off(hook: string, id: number): void;
	};
	const granted = hooks.on(CARD_REQUEST_GRANTED_HOOK, (payload) => {
		if (ours(payload)) settle('granted');
	});
	const refused = hooks.on(CARD_REQUEST_REJECTED_HOOK, (payload) => {
		if (ours(payload)) settle('refused');
	});
	const timer = setTimeout(() => settle('noAnswer'), CLAIM_WAIT);
	try {
		if (!(await requestInterposeClaim({ messageId, entryId }))) settle('noAnswer');
		const result = await answer;
		if (result === 'noAnswer') void releaseInterpose(messageId, entryId);
		return result;
	} finally {
		clearTimeout(timer);
		hooks.off(CARD_REQUEST_GRANTED_HOOK, granted);
		hooks.off(CARD_REQUEST_REJECTED_HOOK, refused);
	}
}

/** Give back a claim that the hero does not use. */
export function releaseInterpose(messageId: string, entryId: string): Promise<boolean> {
	return releaseInterposeClaimRequest({ messageId, entryId });
}
