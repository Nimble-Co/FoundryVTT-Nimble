import localize from '#utils/localize.js';
import {
	isSaveRunOver,
	type SaveRun,
	type SaveRunOutcome,
	saveRunKey,
	saveRunsOf,
} from '#utils/rolls/saveRuns.js';

const KEY = 'NIMBLE.chat.saveRepeats';

const STATUS_ICONS = {
	pass: 'fa-check',
	fail: 'fa-xmark',
	unknown: 'fa-question',
} as const;

export interface SaveRunChip {
	messageId: string;
	outcome: SaveRunOutcome;
	icon: string;
	label: string;
}

/** The creature that saves, as its row shows it. */
export interface SaverActor {
	isOwner?: boolean;
	rollSavingThrowToChat?(saveKey: string, options: object): unknown;
}

export interface SaveRunRow {
	key: string;
	tokenUuid: string | null;
	name: string;
	img: string;
	actor: SaverActor | null;
	chips: SaveRunChip[];
	/** The card asks this creature for a save, and the user may roll it. */
	asksForSave: boolean;
	saveLabel: string;
	/** The repeats can still be stopped. */
	stoppable: boolean;
	/** "Stopped: <text>" once the user or the GM stopped the repeats. */
	stoppedText: string | null;
}

interface RowCard {
	flags?: Record<string, unknown>;
	system?: unknown;
}

interface SaverDocument {
	name?: string | null;
	img?: string | null;
	texture?: { src?: string | null };
	actor?: (SaverActor & { name?: string | null; img?: string | null }) | null;
}

function saverOf(uuid: string | null): SaverDocument | null {
	return uuid ? (fromUuidSync(uuid as never, { strict: false }) as SaverDocument | null) : null;
}

function chipOf(result: SaveRun['results'][number]): SaveRunChip {
	const word = localize(`${KEY}.results.${result.outcome}`);
	const total = (
		game.messages?.get(result.messageId) as { rolls?: { total?: number }[] } | undefined
	)?.rolls?.[0]?.total;
	return {
		messageId: result.messageId,
		outcome: result.outcome,
		icon: STATUS_ICONS[result.outcome],
		label:
			typeof total === 'number'
				? localize(`${KEY}.result`, { result: word, total: String(total) })
				: word,
	};
}

/**
 * One row for each creature of a save step that repeats: the card's targets first, then each
 * other creature that saved from the step. A row lists its results and asks the creature's owner
 * for the next save until the run is over.
 */
export function saveRunRows(
	card: RowCard | undefined,
	nodeId: string,
	stopText: string,
): SaveRunRow[] {
	const runs = new Map(saveRunsOf(card, nodeId).map((run) => [run.key, run]));
	const targets = ((card?.system ?? {}) as { targets?: string[] }).targets ?? [];
	const keys = [...new Set([...targets.map(saveRunKey), ...runs.keys()])];
	const targetOf = new Map(targets.map((uuid) => [saveRunKey(uuid), uuid]));

	return keys.flatMap((key) => {
		const run = runs.get(key);
		const tokenUuid = run?.tokenUuid ?? targetOf.get(key) ?? null;
		const token = saverOf(tokenUuid);
		const actor = token
			? (token.actor ?? null)
			: (saverOf(run?.actorUuid ?? null) as SaverDocument['actor']);
		if (!token && !actor) return [];
		const results = run?.results ?? [];
		const over = isSaveRunOver({ results, stopped: run?.stopped ?? false });
		return [
			{
				key,
				tokenUuid,
				name: token?.name ?? actor?.name ?? '',
				img: token?.texture?.src || actor?.img || 'icons/svg/mystery-man.svg',
				actor: actor ?? null,
				chips: results.map(chipOf),
				asksForSave: !over && !!actor?.isOwner,
				saveLabel: localize(results.length ? `${KEY}.saveAgain` : 'NIMBLE.prompts.rollSavingThrow'),
				stoppable: !over,
				stoppedText: run?.stopped ? localize(`${KEY}.stopped`, { text: stopText }) : null,
			},
		];
	});
}

/** The text of the stop button: the author's, or "Stop". */
export function stopButtonText(stopText: string | undefined): string {
	return stopText?.trim() || localize(`${KEY}.stop`);
}
