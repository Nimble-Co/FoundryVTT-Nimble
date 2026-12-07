import { SYSTEM_ID } from '#system';

export type SaveRunOutcome = 'pass' | 'fail' | 'unknown';

export interface SaveRunResult {
	/** The save card. */
	messageId: string;
	outcome: SaveRunOutcome;
}

/** The saves of one creature from a save step that repeats, as its card lists them. */
export interface SaveRun {
	key: string;
	tokenUuid: string | null;
	actorUuid: string | null;
	results: SaveRunResult[];
	stopped: boolean;
}

interface FlaggedCard {
	flags?: Record<string, unknown>;
}

const FLAG = 'saveRuns';

/** The key of a creature's run on its card: the id of its token, or else of its actor. */
export function saveRunKey(uuid: string): string {
	return uuid.split('.').at(-1) ?? uuid;
}

const runPath = (nodeId: string, key: string) => `flags.${SYSTEM_ID}.${FLAG}.${nodeId}.${key}`;

/** Each creature's run of the save step `nodeId` on the card, in the order they started. */
export function saveRunsOf(card: FlaggedCard | null | undefined, nodeId: string): SaveRun[] {
	const byStep = (card?.flags?.[SYSTEM_ID] as Record<string, unknown> | undefined)?.[FLAG] as
		| Record<string, Record<string, Partial<SaveRun>>>
		| undefined;
	return Object.entries(byStep?.[nodeId] ?? {}).map(([key, run]) => ({
		key,
		tokenUuid: run?.tokenUuid ?? null,
		actorUuid: run?.actorUuid ?? null,
		results: Array.isArray(run?.results) ? run.results : [],
		stopped: run?.stopped === true,
	}));
}

/** A run is over once a save succeeds, or once the user or the GM stops it. */
export function isSaveRunOver(run: Pick<SaveRun, 'results' | 'stopped'>): boolean {
	return run.stopped || run.results.some((result) => result.outcome === 'pass');
}

/**
 * Whether a save counts in its creature's run: a new save counts only until the run is over, and
 * a change to a result that the run has always counts.
 */
export function countsInSaveRun(
	card: FlaggedCard,
	nodeId: string,
	saverUuid: string | null,
	messageId: string,
): boolean {
	if (!saverUuid) return true;
	const run = saveRunsOf(card, nodeId).find((each) => each.key === saveRunKey(saverUuid));
	return (
		!run || run.results.some((result) => result.messageId === messageId) || !isSaveRunOver(run)
	);
}

/**
 * The card changes that put a save's result in its creature's run: a new result goes at the end,
 * and a changed one stays in its place. Null when the run already has it.
 */
export function saveRunResultChanges(
	card: FlaggedCard,
	nodeId: string,
	saver: { tokenUuid: string | null; actorUuid: string | null },
	result: SaveRunResult,
): Record<string, unknown> | null {
	const uuid = saver.tokenUuid ?? saver.actorUuid;
	if (!uuid) return null;
	const key = saveRunKey(uuid);
	const results = saveRunsOf(card, nodeId).find((run) => run.key === key)?.results ?? [];
	const index = results.findIndex((each) => each.messageId === result.messageId);
	if (index >= 0 && results[index].outcome === result.outcome) return null;
	const next =
		index >= 0 ? results.map((each, i) => (i === index ? result : each)) : [...results, result];
	const path = runPath(nodeId, key);
	return {
		[`${path}.tokenUuid`]: saver.tokenUuid,
		[`${path}.actorUuid`]: saver.actorUuid,
		[`${path}.results`]: next,
	};
}

/** The card flag that stops a creature's run, under the system's scope: it is asked for no more saves. */
export function saveRunStopFlag(nodeId: string, key: string): string {
	return `${FLAG}.${nodeId}.${key}.stopped`;
}
