import { SYSTEM_ID } from '#system';
import { rulesThatRun } from '../actorTransformation/rulesThatRun.js';
import type { UsableItem } from '../actorTransformation/unusableReason.js';
import { keyedQueue } from '../keyedQueue.js';
import {
	KEPT_ITEM_CREATE,
	KEPT_ITEM_PATH,
	type KeptItemLink,
	keptItemKey,
	keptItemLinkOf,
} from './keptItemLink.js';

/** The actor flag that holds the grants that started: their key and the item they gave. */
const STARTED_FLAG = 'keptItems';
const STARTED_PATH = `flags.${SYSTEM_ID}.${STARTED_FLAG}`;

interface StartedGrant {
	grant: string;
	uuid: string;
}

function startedGrantsOf(actor: KeptItemHolder): Map<string, StartedGrant> {
	const started = actor.flags?.[SYSTEM_ID]?.[STARTED_FLAG];
	const entries = (Array.isArray(started) ? started : []).filter(
		(entry): entry is StartedGrant =>
			typeof entry?.grant === 'string' && typeof entry.uuid === 'string',
	);
	return new Map(entries.map((entry) => [entry.grant, entry]));
}

/** The fields of a Keep Item rule that the sync reads. */
interface KeepItemRuleData {
	id: string;
	type?: string;
	uuid?: string;
	keepsNow?: boolean;
}

type SourceItem = UsableItem & {
	id: string | null;
	type: string;
	rules?: Map<string, KeepItemRuleData>;
	flags?: Record<string, Record<string, unknown> | undefined>;
	_stats?: { compendiumSource?: string | null } | null;
};

interface KeptItemHolder {
	type: string;
	flags?: Record<string, Record<string, unknown> | undefined>;
	items: Iterable<SourceItem>;
	createEmbeddedDocuments(type: 'Item', data: object[], options?: object): Promise<unknown>;
	deleteEmbeddedDocuments(type: 'Item', ids: string[]): Promise<unknown>;
	update(data: Record<string, unknown>): Promise<unknown>;
}

interface ItemSource {
	_id?: string;
	_stats?: Record<string, unknown>;
	[key: string]: unknown;
}

/** The Keep Item grants that run on the actor now. An Unusable item runs none. */
function grantsThatRun(actor: KeptItemHolder) {
	const grants: Array<{ link: KeptItemLink; uuid: string }> = [];
	for (const item of actor.items) {
		if (!item.id || !item.rules) continue;
		for (const rule of rulesThatRun(actor as never, item, item.rules.values())) {
			if (rule.type !== 'keepItem' || !rule.keepsNow || !rule.uuid) continue;
			grants.push({ link: { item: item.id, rule: rule.id }, uuid: rule.uuid });
		}
	}
	return grants;
}

async function keptItemSource(uuid: string, link: KeptItemLink): Promise<ItemSource | null> {
	const item = (await fromUuid(uuid)) as { toObject(): ItemSource } | null;
	if (!item) return null;
	const { _id, ...source } = item.toObject();
	source._stats = { ...source._stats, compendiumSource: uuid };
	foundry.utils.setProperty(source, KEPT_ITEM_PATH, { ...link });
	return source;
}

/**
 * Gives the hero the item of each Keep Item grant that starts, and takes away the item of each grant
 * that stopped or whose source item left. A grant gives its item once, when it starts: an item the
 * player deleted comes back only when its grant starts again. Only an item linked to a grant is ever
 * taken away.
 */
export async function syncKeptItems(actor: KeptItemHolder): Promise<void> {
	if (actor.type !== 'character') return;
	const running = grantsThatRun(actor);
	const runningKeys = new Set(running.map(({ link }) => keptItemKey(link)));
	const started = startedGrantsOf(actor);
	const linked = [...actor.items].flatMap((item) => {
		const link = keptItemLinkOf(item);
		const uuid = item._stats?.compendiumSource ?? '';
		return link && item.id ? [{ id: item.id, key: keptItemKey(link), uuid }] : [];
	});

	const deleted = linked.filter(({ key }) => !runningKeys.has(key)).map(({ id }) => id);
	const sources: ItemSource[] = [];
	const record: StartedGrant[] = [];
	for (const { link, uuid } of running) {
		const key = keptItemKey(link);
		const ofGrant = linked.filter((item) => item.key === key);
		deleted.push(...ofGrant.filter((item) => item.uuid !== uuid).map(({ id }) => id));
		if (started.get(key)?.uuid === uuid || ofGrant.some((item) => item.uuid === uuid)) {
			record.push({ grant: key, uuid });
			continue;
		}
		const source = await keptItemSource(uuid, link);
		if (!source) continue;
		sources.push(source);
		record.push({ grant: key, uuid });
	}
	if (deleted.length) await actor.deleteEmbeddedDocuments('Item', deleted);
	if (sources.length) await actor.createEmbeddedDocuments('Item', sources, KEPT_ITEM_CREATE);

	const unchanged =
		record.length === started.size &&
		record.every((entry) => started.get(entry.grant)?.uuid === entry.uuid);
	if (!unchanged) await actor.update({ [STARTED_PATH]: record });
}

const queue = keyedQueue();

/** Runs a sync for the actor after the ones that wait, so two never write at once. */
export function queueKeptItemSync(actor: KeptItemHolder & { uuid: string }): Promise<void> {
	return queue
		.run(actor.uuid, () => syncKeptItems(actor))
		.catch((error) => console.error('Nimble | Could not update the Kept Items.', error));
}
