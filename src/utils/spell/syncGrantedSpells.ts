import { SYSTEM_ID } from '#system';
import { rulesThatRun } from '../actorTransformation/rulesThatRun.js';
import type { UsableItem } from '../actorTransformation/unusableReason.js';
import { keyedQueue } from '../keyedQueue.js';
import { buildSpellIndex } from './getSpells.js';
import { getSpellsFromIndex } from './getSpellsFromIndex.js';
import {
	GRANTED_SPELL_CREATE,
	GRANTED_SPELL_PATH,
	type GrantedSpellLink,
	grantedSpellLinkOf,
	grantKey,
} from './grantedSpellLink.js';

/** The actor flag that holds the grants that started: the key of each, item and rule. */
const STARTED_FLAG = 'spellGrants';
const STARTED_PATH = `flags.${SYSTEM_ID}.${STARTED_FLAG}`;

interface GrantRule {
	type?: string;
	id: string;
	grantsNow?: boolean;
	uuids?: string[];
	schools?: string[];
	tiers?: number[];
	utilityOnly?: boolean;
}

type GrantItem = UsableItem & {
	id: string | null;
	type: string;
	rules?: Map<string, GrantRule>;
};

interface GrantActor {
	type: string;
	flags?: Record<string, Record<string, unknown> | undefined>;
	items: Iterable<GrantItem>;
	createEmbeddedDocuments(type: 'Item', data: object[], options?: object): Promise<unknown>;
	deleteEmbeddedDocuments(type: 'Item', ids: string[]): Promise<unknown>;
	update(data: Record<string, unknown>): Promise<unknown>;
}

interface SpellSource {
	_id?: string;
	_stats?: Record<string, unknown>;
	[key: string]: unknown;
}

function startedGrantsOf(actor: GrantActor): Set<string> {
	const started = actor.flags?.[SYSTEM_ID]?.[STARTED_FLAG];
	return new Set(Array.isArray(started) ? started.filter((key) => typeof key === 'string') : []);
}

/** The grants that run on the actor now, by key. An Unusable item runs none. */
function grantsThatRun(
	actor: GrantActor,
): Map<string, { link: GrantedSpellLink; rule: GrantRule }> {
	const grants = new Map<string, { link: GrantedSpellLink; rule: GrantRule }>();
	for (const item of actor.items) {
		if (!item.id || !item.rules) continue;
		for (const rule of rulesThatRun(actor as never, item, item.rules.values())) {
			if (rule.type !== 'grantSpells' || !rule.grantsNow) continue;
			const link = { item: item.id, rule: rule.id };
			grants.set(grantKey(link), { link, rule });
		}
	}
	return grants;
}

/** The compendium spells of a grant: its named spells, else its schools and tiers. */
async function spellUuidsOf(rule: GrantRule): Promise<string[]> {
	const uuids = (rule.uuids ?? []).filter(Boolean);
	if (uuids.length) return uuids;
	const schools = (rule.schools ?? []).filter((school) => school !== 'known');
	if (!schools.length) return [];
	const index = await buildSpellIndex();
	return getSpellsFromIndex(index, schools, rule.tiers ?? [0], {
		utilityOnly: rule.utilityOnly ?? false,
	}).map(({ uuid }) => uuid);
}

async function grantedSpellSources(rule: GrantRule, link: GrantedSpellLink) {
	const sources: SpellSource[] = [];
	for (const uuid of await spellUuidsOf(rule)) {
		const spell = (await fromUuid(uuid)) as { type?: string; toObject(): SpellSource } | null;
		if (spell?.type !== 'spell') continue;
		const { _id, ...source } = spell.toObject();
		source._stats = { ...source._stats, compendiumSource: uuid };
		foundry.utils.setProperty(source, GRANTED_SPELL_PATH, { ...link });
		sources.push(source);
	}
	return sources;
}

/**
 * Gives the hero the Granted Spells of each grant that starts, and deletes those of each grant that
 * ended or whose item left. A grant writes its spells once, when it starts: a Granted Spell deleted by
 * hand comes back only when its grant starts again. Only a spell linked to a grant is ever deleted.
 * A grant that found no spell to give does not count as started, so the next sync tries again.
 */
export async function syncGrantedSpells(actor: GrantActor): Promise<void> {
	if (actor.type !== 'character') return;
	const running = grantsThatRun(actor);
	const started = startedGrantsOf(actor);
	const linked = [...actor.items].flatMap((item) => {
		const link = item.type === 'spell' ? grantedSpellLinkOf(item) : null;
		return link && item.id ? [{ id: item.id, key: grantKey(link) }] : [];
	});

	const ended = linked.filter(({ key }) => !running.has(key)).map(({ id }) => id);
	if (ended.length) await actor.deleteEmbeddedDocuments('Item', ended);

	const linkedKeys = new Set(linked.map(({ key }) => key));
	const startedKeys: string[] = [];
	const sources: SpellSource[] = [];
	for (const [key, { link, rule }] of running) {
		if (started.has(key) || linkedKeys.has(key)) {
			startedKeys.push(key);
			continue;
		}
		const made = await grantedSpellSources(rule, link);
		if (made.length) startedKeys.push(key);
		sources.push(...made);
	}
	if (sources.length) await actor.createEmbeddedDocuments('Item', sources, GRANTED_SPELL_CREATE);

	if (startedKeys.length !== started.size || startedKeys.some((key) => !started.has(key))) {
		await actor.update({ [STARTED_PATH]: startedKeys });
	}
}

const queue = keyedQueue();

/** Runs a sync for the actor after the ones that wait, so two never write at once. */
export function queueGrantedSpellSync(actor: GrantActor & { uuid: string }): Promise<void> {
	return queue
		.run(actor.uuid, () => syncGrantedSpells(actor))
		.catch((error) => console.error('Nimble | Could not update the Granted Spells.', error));
}
