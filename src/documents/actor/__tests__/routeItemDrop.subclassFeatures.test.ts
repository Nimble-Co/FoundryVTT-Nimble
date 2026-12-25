import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	buildRealIndex,
	loadAllFeatureDocs,
	restoreMocks,
} from '../../../../tests/fixtures/classProgression.ts';

/**
 * A subclass dropped on a hero's sheet gives the subclass features of every level up to the
 * hero's class level, as the level-up does, and a replaced subclass takes its own features with
 * it. Drives the real drop route and the real subclass index over the pack data.
 */

let routeItemDrop: typeof import('../routeItemDrop.js').routeItemDrop;

const docs = loadAllFeatureDocs();

function feature(name: string) {
	const doc = docs.find((candidate) => candidate.name === name);
	if (!doc) throw new Error(`No feature named ${name}`);
	return doc;
}

interface HeldItem {
	id: string;
	name: string;
	type: string;
	system: Record<string, unknown>;
	_stats?: { compendiumSource?: string };
}

interface HistoryEntry {
	level: number;
	grantedFeatureIds: string[];
	subclassId?: string | null;
}

/** A feature on the sheet, copied from its pack entry. */
function held(id: string, name: string): HeldItem {
	const doc = feature(name);
	return {
		id,
		name: doc.name,
		type: 'feature',
		system: doc.system,
		_stats: { compendiumSource: doc.uuid },
	};
}

const subclassItem = (id: string, name: string): HeldItem => ({
	id,
	name,
	type: 'subclass',
	system: { parentClass: 'commander', identifier: '' },
});

function entry(level: number, grantedFeatureIds: string[] = [], subclassId: string | null = null) {
	return { level, grantedFeatureIds, subclassId } as HistoryEntry;
}

function hero(level: number, items: HeldItem[], history: HistoryEntry[]) {
	return {
		type: 'character',
		isOwner: true,
		levels: { character: level },
		classes: { commander: { identifier: 'commander', system: { classLevel: level } } },
		system: { levelUpHistory: history },
		items: Object.assign([...items], {
			has: (id: string) => items.some((item) => item.id === id),
			get: (id: string) => items.find((item) => item.id === id),
		}),
		createEmbeddedDocuments: vi.fn(async (_type: string, sources: Record<string, unknown>[]) =>
			sources.map((source) => ({ ...source, id: source._id })),
		),
		deleteEmbeddedDocuments: vi.fn(async (_type: string, _ids: string[]) => []),
		update: vi.fn(async (_data: Record<string, unknown>) => undefined),
	};
}

async function dropSubclass(actor: ReturnType<typeof hero>, name: string) {
	const data = {
		_id: 'dropped',
		name,
		type: 'subclass',
		system: { parentClass: 'commander', identifier: '' },
	};
	const g = globalThis as unknown as {
		Item: { implementation?: unknown };
		Hooks: { call: ReturnType<typeof vi.fn> };
	};
	g.Hooks.call.mockReturnValue(true);
	g.Item.implementation = {
		fromDropData: vi.fn(async () => ({
			id: 'dropped',
			uuid: 'Compendium.nimble.nimble-subclasses.Item.dropped',
			toObject: () => structuredClone(data),
		})),
	};
	return routeItemDrop({
		actor: actor as unknown as Actor.Implementation,
		sheet: {} as foundry.applications.sheets.ActorSheetV2.Any,
		data: { type: 'Item', uuid: 'Compendium.nimble.nimble-subclasses.Item.dropped' },
	});
}

const created = (actor: ReturnType<typeof hero>) =>
	actor.createEmbeddedDocuments.mock.calls.flatMap(([, sources]) => sources) as Array<
		Record<string, unknown> & { _id?: string; name?: string; type?: string }
	>;

const createdFeatureNames = (actor: ReturnType<typeof hero>) =>
	created(actor)
		.filter((source) => source.type === 'feature')
		.map((source) => source.name)
		.sort();

const deletedIds = (actor: ReturnType<typeof hero>) =>
	actor.deleteEmbeddedDocuments.mock.calls.flatMap(([, ids]) => ids).sort();

function writtenHistory(actor: ReturnType<typeof hero>): HistoryEntry[] {
	const update = actor.update.mock.calls.at(-1)?.[0];
	return (update?.['system.levelUpHistory'] as HistoryEntry[]) ?? [];
}

const idOf = (actor: ReturnType<typeof hero>, name: string) =>
	created(actor).find((source) => source.name === name)?._id;

beforeAll(async () => {
	await buildRealIndex();
	const byUuid = new Map(docs.map((doc) => [doc.uuid, doc]));
	(globalThis as unknown as { fromUuid: unknown }).fromUuid = async (uuid: string) => {
		const doc = byUuid.get(uuid);
		return doc ? { ...doc, toObject: () => structuredClone(doc) } : null;
	};
	vi.resetModules();
	({ routeItemDrop } = await import('../routeItemDrop.js'));
});

afterAll(() => {
	restoreMocks();
});

beforeEach(() => {
	const api = (
		globalThis as unknown as { foundry: { applications: { api: Record<string, unknown> } } }
	).foundry.applications.api;
	api.DialogV2 = { confirm: vi.fn(async () => true) };
});

describe('a subclass dropped on a hero who has none', () => {
	it('gives the subclass features of every level up to the class level', async () => {
		const actor = hero(7, [], [entry(2), entry(3), entry(4), entry(5), entry(6), entry(7)]);

		expect((await dropSubclass(actor, 'Champion of the Bulwark')).kind).toBe('created');

		expect(createdFeatureNames(actor)).toEqual(['Armor Master', 'Juggernaut', 'Shield Expert']);
	});

	it('writes each feature into the history of its level, and the subclass into level 3', async () => {
		const actor = hero(7, [], [entry(2), entry(3), entry(4), entry(5), entry(6), entry(7)]);

		await dropSubclass(actor, 'Champion of the Bulwark');

		const history = writtenHistory(actor);
		const subclassId = created(actor).find((source) => source.type === 'subclass')?._id;
		const level3 = history.find((row) => row.level === 3);
		expect(level3?.subclassId).toBe(subclassId);
		expect([...(level3?.grantedFeatureIds ?? [])].sort()).toEqual(
			[idOf(actor, 'Armor Master'), idOf(actor, 'Shield Expert')].sort(),
		);
		expect(history.find((row) => row.level === 7)?.grantedFeatureIds).toEqual([
			idOf(actor, 'Juggernaut'),
		]);
	});

	it('does not give a feature the hero already has', async () => {
		const actor = hero(3, [held('own-shield', 'Shield Expert')], [entry(2), entry(3)]);

		await dropSubclass(actor, 'Champion of the Bulwark');

		expect(createdFeatureNames(actor)).toEqual(['Armor Master']);
	});
});

describe('a subclass dropped in place of another', () => {
	const vanguardHero = () =>
		hero(
			7,
			[
				subclassItem('old-subclass', 'Champion of the Vanguard'),
				held('advance', 'Advance!'),
				held('experienced', 'Experienced Commander.'),
				held('by-hand', 'Survey the Battlefield.'),
				held('order', 'Face Me!'),
			],
			[
				entry(2, ['order']),
				entry(3, ['advance'], 'old-subclass'),
				entry(4),
				entry(5),
				entry(6),
				entry(7, ['experienced']),
			],
		);

	it('removes the old subclass and the features its levels gave', async () => {
		const actor = vanguardHero();

		await dropSubclass(actor, 'Champion of the Bulwark');

		expect(deletedIds(actor)).toEqual(['advance', 'experienced', 'old-subclass']);
	});

	it('keeps a feature of the old subclass that the player added by hand, and other features', async () => {
		const actor = vanguardHero();

		await dropSubclass(actor, 'Champion of the Bulwark');

		expect(deletedIds(actor)).not.toContain('by-hand');
		expect(deletedIds(actor)).not.toContain('order');
	});

	it('gives the new features and writes the history so a level-down removes the right items', async () => {
		const actor = vanguardHero();

		await dropSubclass(actor, 'Champion of the Bulwark');

		expect(createdFeatureNames(actor)).toEqual(['Armor Master', 'Juggernaut', 'Shield Expert']);
		const history = writtenHistory(actor);
		const subclassId = created(actor).find((source) => source.type === 'subclass')?._id;
		expect(history.find((row) => row.level === 2)?.grantedFeatureIds).toEqual(['order']);
		const level3 = history.find((row) => row.level === 3);
		expect(level3?.subclassId).toBe(subclassId);
		expect([...(level3?.grantedFeatureIds ?? [])].sort()).toEqual(
			[idOf(actor, 'Armor Master'), idOf(actor, 'Shield Expert')].sort(),
		);
		expect(history.find((row) => row.level === 7)?.grantedFeatureIds).toEqual([
			idOf(actor, 'Juggernaut'),
		]);
	});
});

describe('a subclass dropped before the hero can have its features', () => {
	it('lands on a hero below level 3, with no features and the history unchanged', async () => {
		const actor = hero(2, [], [entry(2)]);

		expect((await dropSubclass(actor, 'Champion of the Bulwark')).kind).toBe('created');

		expect(created(actor).map((source) => source.type)).toEqual(['subclass']);
		expect(writtenHistory(actor)).toEqual([entry(2)]);
	});

	it('lands on a hero without its class, with no features and the history unchanged', async () => {
		const actor = hero(5, [], [entry(2), entry(3), entry(4), entry(5)]);
		actor.classes = {} as never;

		expect((await dropSubclass(actor, 'Champion of the Bulwark')).kind).toBe('created');

		expect(created(actor).map((source) => source.type)).toEqual(['subclass']);
		expect(actor.update).not.toHaveBeenCalled();
	});
});
