import { SYSTEM_ID } from '#system';
import type { GrantSpellsRuleData } from '../../models/rules/grantSpells.js';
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

/** The actor flag that holds the grants that started: their key, their spell fields, and the spells they gave. */
const STARTED_FLAG = 'spellGrants';
const STARTED_PATH = `flags.${SYSTEM_ID}.${STARTED_FLAG}`;

type GrantItem = UsableItem & {
	id: string | null;
	type: string;
	rules?: Map<string, GrantSpellsRuleData>;
	_stats?: { compendiumSource?: string | null } | null;
};

interface StartedGrant {
	grant: string;
	/** The spell fields of the rule when it gave its spells. */
	source: string;
	/** The compendium spells it gave. */
	spells: string[];
}

interface GrantedSpellHolder {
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

function startedGrantsOf(actor: GrantedSpellHolder): Map<string, StartedGrant> {
	const started = actor.flags?.[SYSTEM_ID]?.[STARTED_FLAG];
	const entries = (Array.isArray(started) ? started : []).filter(
		(entry): entry is StartedGrant =>
			typeof entry?.grant === 'string' &&
			typeof entry.source === 'string' &&
			Array.isArray(entry.spells),
	);
	return new Map(entries.map((entry) => [entry.grant, entry]));
}

/** What decides the spells of a grant. An edit that changes it changes the Granted Spells. */
function spellFieldsOf({ uuids, schools, tiers, utilityOnly }: GrantSpellsRuleData): string {
	return JSON.stringify({ uuids, schools, tiers, utilityOnly });
}

/** The grants that run on the actor now, by key. An Unusable item runs none. */
function grantsThatRun(
	actor: GrantedSpellHolder,
): Map<string, { link: GrantedSpellLink; rule: GrantSpellsRuleData }> {
	const grants = new Map<string, { link: GrantedSpellLink; rule: GrantSpellsRuleData }>();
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
async function spellUuidsOf(rule: GrantSpellsRuleData): Promise<string[]> {
	const uuids = [...new Set((rule.uuids ?? []).filter(Boolean))];
	if (uuids.length) return uuids;
	const schools = (rule.schools ?? []).filter((school) => school !== 'known');
	if (!schools.length) return [];
	const index = await buildSpellIndex();
	return getSpellsFromIndex(index, schools, rule.tiers ?? [0], {
		utilityOnly: rule.utilityOnly ?? false,
	}).map(({ uuid }) => uuid);
}

async function grantedSpellSources(uuids: readonly string[], link: GrantedSpellLink) {
	const sources: SpellSource[] = [];
	for (const uuid of uuids) {
		const spell = (await fromUuid(uuid)) as { type?: string; toObject(): SpellSource } | null;
		if (spell?.type !== 'spell') continue;
		const { _id, ...source } = spell.toObject();
		source._stats = { ...source._stats, compendiumSource: uuid };
		foundry.utils.setProperty(source, GRANTED_SPELL_PATH, { ...link });
		sources.push(source);
	}
	return sources;
}

const uuidOf = (source: SpellSource) => String(source._stats?.compendiumSource ?? '');

/**
 * Gives the hero the Granted Spells of each grant that starts, and deletes those of each grant that
 * ended or whose item left. A grant writes its spells once, when it starts: a Granted Spell deleted by
 * hand comes back only when its grant starts again. An edit of a running grant that names other
 * spells deletes the ones it no longer names and gives the new ones. Only a spell linked to a grant
 * is ever deleted, and never one from a class feature. A grant that found no spell to give does not count as started, so the next sync
 * tries again.
 */
export async function syncGrantedSpells(actor: GrantedSpellHolder): Promise<void> {
	if (actor.type !== 'character') return;
	const running = grantsThatRun(actor);
	const started = startedGrantsOf(actor);
	const linked = [...actor.items].flatMap((item) => {
		const link = item.type === 'spell' ? grantedSpellLinkOf(item) : null;
		const uuid = item._stats?.compendiumSource ?? '';
		return link && !link.stays && item.id ? [{ id: item.id, key: grantKey(link), uuid }] : [];
	});
	const linkedOf = (key: string) => linked.filter((spell) => spell.key === key);

	const deleted = linked.filter(({ key }) => !running.has(key)).map(({ id }) => id);
	const sources: SpellSource[] = [];
	const record: StartedGrant[] = [];
	for (const [key, { link, rule }] of running) {
		const fields = spellFieldsOf(rule);
		const before =
			started.get(key) ??
			(linkedOf(key).length
				? { grant: key, source: fields, spells: linkedOf(key).map(({ uuid }) => uuid) }
				: null);
		if (before?.source === fields) {
			record.push(before);
			continue;
		}
		const wanted = await spellUuidsOf(rule);
		const kept = (before?.spells ?? []).filter((uuid) => wanted.includes(uuid));
		const made = await grantedSpellSources(
			wanted.filter((uuid) => !kept.includes(uuid)),
			link,
		);
		for (const spell of linkedOf(key)) {
			if (!wanted.includes(spell.uuid)) deleted.push(spell.id);
		}
		sources.push(...made);
		const spells = [...kept, ...made.map(uuidOf)];
		if (before || spells.length) record.push({ grant: key, source: fields, spells });
	}
	if (deleted.length) await actor.deleteEmbeddedDocuments('Item', deleted);
	if (sources.length) await actor.createEmbeddedDocuments('Item', sources, GRANTED_SPELL_CREATE);

	const unchanged =
		record.length === started.size &&
		record.every((entry) => JSON.stringify(entry) === JSON.stringify(started.get(entry.grant)));
	if (!unchanged) await actor.update({ [STARTED_PATH]: record });
}

const queue = keyedQueue();

/** Runs a sync for the actor after the ones that wait, so two never write at once. */
export function queueGrantedSpellSync(actor: GrantedSpellHolder & { uuid: string }): Promise<void> {
	return queue
		.run(actor.uuid, () => syncGrantedSpells(actor))
		.catch((error) => console.error('Nimble | Could not update the Granted Spells.', error));
}
