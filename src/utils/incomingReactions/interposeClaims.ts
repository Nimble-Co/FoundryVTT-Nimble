import { type CardRequester, grantCardRequest } from '../chat/cardOperations.js';
import { incomingReactionsOf, runReaction } from '../chat/reactionRun.js';
import type { IncomingReactionEntry } from './incomingReactionEntry.js';

/**
 * A claim holds the Interpose for an ally while the hero who claimed it pays its row and starts
 * its Form. A claim that is not used goes after this many ms, so a lost client does not hold
 * the ally.
 */
const CLAIM_HOLD = 30_000;

interface Claim {
	entryId: string;
	userId: string;
	until: number;
}

/**
 * The claims, by `<messageId>:<ally token>`. Only the primary GM runs Interposes, so its memory
 * is enough. A reload drops them, and the Interpose then works as with no claim.
 */
const claims = new Map<string, Claim>();

type ClaimedEntry = Pick<IncomingReactionEntry, 'id' | 'targetTokenUuid'>;

const keyOf = (messageId: string, entry: ClaimedEntry) =>
	`${messageId}:${entry.targetTokenUuid ?? ''}`;

function liveClaim(key: string): Claim | null {
	const claim = claims.get(key);
	if (!claim) return null;
	if (claim.until > Date.now()) return claim;
	claims.delete(key);
	return null;
}

/** Another hero's claim holds this entry's ally. */
export function claimedByAnother(messageId: string, entry: ClaimedEntry): boolean {
	const claim = liveClaim(keyOf(messageId, entry));
	return !!claim && claim.entryId !== entry.id;
}

/** The Interpose of this entry happened: its claim is done. */
export function dropInterposeClaim(messageId: string, entry: ClaimedEntry): void {
	const key = keyOf(messageId, entry);
	if (claims.get(key)?.entryId === entry.id) claims.delete(key);
}

/** The hero who claimed this entry gives the claim back. */
export function releaseInterposeClaim(
	messageId: string,
	entryId: string,
	requester: CardRequester,
): void {
	for (const [key, claim] of claims) {
		if (!key.startsWith(`${messageId}:`) || claim.entryId !== entryId) continue;
		if (claim.userId === requester.userId) claims.delete(key);
	}
}

/**
 * On the GM: hold the Interpose of this entry for its hero, after the same checks as the
 * Interpose itself, and tell the hero. Refused when the Interpose cannot happen now or another
 * hero claimed that ally first.
 */
export async function claimInterposeOnCard(
	message: { id?: string | null; system: unknown },
	entryId: string,
	requester: CardRequester,
): Promise<boolean> {
	const messageId = message.id ?? '';
	const granted = await runReaction({
		messageId,
		requester,
		lockKey: null,
		entry: {
			id: entryId,
			kind: 'redirectToSelf',
			entries: () => incomingReactionsOf(message.system),
		},
		work: async ({ entry, refuse }) => {
			if (!entry.tokenUuid || claimedByAnother(messageId, entry)) {
				refuse('NIMBLE.chat.incomingReactions.useFailed');
				return false;
			}
			claims.set(keyOf(messageId, entry), {
				entryId,
				userId: requester.userId,
				until: Date.now() + CLAIM_HOLD,
			});
			grantCardRequest({ messageId, entryId, userId: requester.userId });
			return true;
		},
	});
	return granted === true;
}
