import { SYSTEM_ID } from '#system';
import localize from '../localize.js';

const QUERY_NAME = `${SYSTEM_ID}.askOwner`;
const QUERY_TIMEOUT_MS = 5 * 60 * 1000;
/** A use clicked just before the window closes still has this long to finish. */
const USE_GRACE_MS = 60 * 1000;

/** A yes or no question about a Wound or a drop to 0 HP. `kind` picks the `NIMBLE.wounds.<kind>` words. */
interface YesNoQuestion {
	kind: 'pending' | 'drop' | 'move';
	name: string;
	count?: number;
}

/**
 * A drop to 0 HP that a use of the item stops. The roll window of the item is the question, and a use
 * is a yes. `creature` names the creature that drops when it is not the owner's own.
 */
interface UseItemQuestion {
	kind: 'useItem';
	name: string;
	itemUuid: string;
	damage: number | null;
	creature?: string;
}

export type OwnerQuestion = YesNoQuestion | UseItemQuestion;

interface OwnedCreature {
	uuid?: string | null;
	testUserPermission?(user: unknown, level: number): boolean;
}

interface QueryUser {
	active: boolean;
	isGM: boolean;
	query(name: string, data: object, options: { timeout: number }): Promise<unknown>;
}

function escapeName(name: string): string {
	const escapeHtml = foundry.utils?.escapeHTML;
	return typeof escapeHtml === 'function' ? escapeHtml(name) : name;
}

interface QuestionOptions {
	question: {
		lead: string;
		leadIcon: string;
		note: string;
		cancelLabel: string;
		namesSpend: boolean;
		signal: AbortSignal;
	};
	onUsed: () => void;
}

/** The item of a use question, used through its creature as a use from the sheet is. */
interface QuestionItem {
	actor?: {
		name?: string | null;
		prepareUseOf?(
			item: unknown,
			options: QuestionOptions,
		): Promise<{ finish(): Promise<unknown> } | null>;
	} | null;
}

/** The creature named in the words: one that is not the owner's own, or any creature for the GM. */
function namedCreature({ creature }: UseItemQuestion, item: QuestionItem): string {
	if (creature) return creature;
	return game.user?.isGM ? (item.actor?.name ?? '') : '';
}

/** The words of the window. They are text, so the window escapes the name. */
function wordsOf(question: UseItemQuestion, item: QuestionItem) {
	const words = 'NIMBLE.wounds.useItem';
	const name = namedCreature(question, item);
	const hasDamage = typeof question.damage === 'number' && question.damage > 0;
	const lead = `${name ? 'leadOther' : 'lead'}${hasDamage ? '' : 'NoDamage'}`;
	const data = { damage: String(question.damage ?? 0), name };
	return {
		lead: localize(`${words}.${lead}`, data),
		note: localize(`${words}.${name ? 'noteOther' : 'note'}`, data),
	};
}

/**
 * Opens the roll window of the item. With no answer in time, the window closes, and a use that
 * has not spent yet stops, so the asker's later timeout and a use cannot both happen. A use that
 * fails after it happened is still a use.
 */
async function useItemHere(question: UseItemQuestion): Promise<boolean> {
	const unanswered = new AbortController();
	const timer = setTimeout(() => unanswered.abort(), QUERY_TIMEOUT_MS);
	let used = false;
	try {
		const item = (await fromUuid(question.itemUuid as never)) as unknown as QuestionItem | null;
		const actor = item?.actor;
		if (!item || typeof actor?.prepareUseOf !== 'function') return false;
		const use = await actor.prepareUseOf(item, {
			question: {
				...wordsOf(question, item),
				leadIcon: 'fa-solid fa-heart-crack',
				cancelLabel: localize('NIMBLE.wounds.drop.skip'),
				namesSpend: true,
				signal: unanswered.signal,
			},
			onUsed: () => {
				used = true;
			},
		});
		await use?.finish();
		return used;
	} catch (error) {
		console.error('Nimble | The use that answers a drop to 0 HP failed.', error);
		return used;
	} finally {
		clearTimeout(timer);
	}
}

async function askHere(question: OwnerQuestion): Promise<boolean> {
	if (question.kind === 'useItem') return useItemHere(question);
	try {
		const dialog = foundry.applications?.api?.DialogV2;
		if (!dialog?.confirm) return false;
		const words = `NIMBLE.wounds.${question.kind}`;
		const yes = await dialog.confirm({
			window: { title: localize(`${words}.chooseTitle`) },
			content: `<p>${localize(`${words}.offer`, {
				name: escapeName(question.name),
				count: String(question.count ?? 1),
			})}</p>`,
			yes: { label: localize(`${words}.use`) },
			no: { label: localize(`${words}.skip`) },
			rejectClose: false,
		});
		return yes === true;
	} catch {
		return false;
	}
}

function onlineOwner(actor: OwnedCreature): QueryUser | null {
	const level = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
	const owns = (user: QueryUser) =>
		user.active && !user.isGM && !!actor.testUserPermission?.(user, level);
	const self = game.user as unknown as QueryUser | null;
	if (self && owns(self)) return self;
	const users = Array.from(game.users ?? []) as unknown as QueryUser[];
	return users.find(owns) ?? null;
}

/**
 * Asks the player who owns the creature, on their own client. This client asks
 * when this user owns it, or when no player who owns it is online. A closed dialog, or no answer
 * in time, is a no. A `useItem` question is a yes only when the item was used.
 */
export async function askOwner(actor: object, question: OwnerQuestion): Promise<boolean> {
	const owner = onlineOwner(actor as OwnedCreature);
	if (!owner || (owner as unknown) === game.user) return askHere(question);
	try {
		const timeout = QUERY_TIMEOUT_MS + (question.kind === 'useItem' ? USE_GRACE_MS : 0);
		const answer = await owner.query(QUERY_NAME, { question }, { timeout });
		return answer === true;
	} catch {
		return false;
	}
}

export function registerAskOwnerQuery(): void {
	Hooks.once('init', () => {
		const queries = CONFIG.queries as unknown as Record<string, (data: never) => Promise<boolean>>;
		queries[QUERY_NAME] = async (data: { question: OwnerQuestion }) => askHere(data.question);
	});
}
