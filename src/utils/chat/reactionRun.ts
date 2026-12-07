import { runningRule } from '#utils/actor/actorRules.js';
import type { IncomingReactionEntry } from '#utils/incomingReactions/incomingReactionEntry.js';
import { keyedQueue } from '#utils/keyedQueue.ts';
import { type CardRequester, mayActFor, rejectCardRequest } from './cardOperations.js';

/** Tell the one who asked why the GM did not do it. Names `refusalId` in place of the run's id. */
type Refuse = (reasonKey: string, refusalId?: string) => void;

/** What the work of a run gets. */
interface ReactionUse<TEntry> {
	/** The live entry the run names, checked again in the queue. */
	entry: TEntry;
	refuse: Refuse;
}

/** The entry a run uses. It must stand when the run's turn comes. */
interface NamedEntry {
	id: string;
	kind: IncomingReactionEntry['kind'];
	/** The card's live entries. */
	entries(): IncomingReactionEntry[];
	/** An entry that no longer stands is dropped without a refusal. */
	silent?: boolean;
}

interface RunBase {
	messageId: string;
	requester: CardRequester;
	/**
	 * A second request with this key while one runs is dropped. Each kind has its
	 * own keys, so two kinds on one card only wait for each other. Null: the run
	 * only waits its turn.
	 */
	lockKey: string | null;
	/** The entry, line or record a refusal names. The named entry's id by default. */
	refusalId?: string;
}

interface EntryRun<T> extends RunBase {
	entry: NamedEntry;
	work(use: ReactionUse<IncomingReactionEntry>): Promise<T>;
}

interface PlainRun<T> extends RunBase {
	entry?: undefined;
	work(use: ReactionUse<null>): Promise<T>;
}

/**
 * Reaction writes per card, one at a time. Each one reads the card, awaits (a
 * roll, a pool write) and writes the whole array back; two at once on one card
 * would each write a stale copy. Requests all run on the primary GM's client, so
 * a queue on that client is enough. Keyed by card, not by entry: the array is
 * shared.
 */
const cardWrites = keyedQueue();

/**
 * Runs in flight, by `<messageId>:<lockKey>`. `used` is written only at the end
 * of a run, so a repeat request in that window would pass the check and pay or
 * land twice.
 */
const inFlight = new Set<string>();

/** The incoming reactions of a card's system data. */
function incomingReactionsOf(system: unknown): IncomingReactionEntry[] {
	return (
		(system as { incomingReactions?: IncomingReactionEntry[] } | null)?.incomingReactions ?? []
	);
}

/** These entries with the matching ones stamped used, with the patch. */
function withUsed(
	entries: readonly IncomingReactionEntry[],
	matches: (entry: IncomingReactionEntry) => boolean,
	patch: Partial<IncomingReactionEntry> = {},
): IncomingReactionEntry[] {
	return entries.map((entry) => (matches(entry) ? { ...entry, used: true, ...patch } : entry));
}

/** Run a write to the card after the reaction writes on it now. On any client. */
function queueCardWrite<T>(messageId: string, task: () => Promise<T>): Promise<T> {
	return cardWrites.run(messageId, task);
}

/**
 * The entry still stands: unused, of the kind, and its rule still runs. The one
 * who asked is a GM on their own client, or owns the reacting actor.
 */
function standingEntry(named: NamedEntry, requester: CardRequester): IncomingReactionEntry | null {
	const entry = named.entries().find((each) => each.id === named.id);
	if (!entry || entry.used || entry.kind !== named.kind) return null;
	if (!mayActFor(entry.actorUuid, requester)) return null;
	if (entry.source === 'rule' && entry.itemUuid && !runningRule(entry.itemUuid, entry.ruleId)) {
		return null;
	}
	return entry;
}

function runInQueue<T>(run: EntryRun<T> | PlainRun<T>): Promise<T | undefined> {
	const { messageId, requester } = run;
	const refuse: Refuse = (reasonKey, refusalId = run.refusalId ?? run.entry?.id) =>
		rejectCardRequest({
			messageId,
			...(refusalId === undefined ? {} : { entryId: refusalId }),
			userId: requester.userId,
			reasonKey,
		});
	if (!run.entry) return run.work({ entry: null, refuse });
	const entry = standingEntry(run.entry, requester);
	if (entry) return run.work({ entry, refuse });
	if (!run.entry.silent) refuse('NIMBLE.chat.incomingReactions.useFailed');
	return Promise.resolve(undefined);
}

/**
 * Use a reaction on a card, on the GM client: one run per lock key at a time,
 * in the card's write queue, with the entry it names checked again. Gives the
 * result of the work, or undefined when it did not run.
 */
async function runReaction<T>(run: EntryRun<T> | PlainRun<T>): Promise<T | undefined> {
	if (!game.user?.isGM) return undefined;
	const lock = run.lockKey === null ? null : `${run.messageId}:${run.lockKey}`;
	if (lock !== null) {
		if (inFlight.has(lock)) return undefined;
		inFlight.add(lock);
	}
	try {
		return await queueCardWrite(run.messageId, () => runInQueue(run));
	} finally {
		if (lock !== null) inFlight.delete(lock);
	}
}

export type { ReactionUse, Refuse };
export { incomingReactionsOf, queueCardWrite, runReaction, withUsed };
