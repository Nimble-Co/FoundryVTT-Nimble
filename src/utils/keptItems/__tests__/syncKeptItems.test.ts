import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { UNUSABLE_REASON } from '../../actorTransformation/unusableReason.js';
import { isKeptItemCreate, keptItemLinkOf } from '../keptItemLink.js';
import { syncKeptItems } from '../syncKeptItems.js';

const EMPOWERED = 'Compendium.nimble.features.Item.empowered';
const OTHER = 'Compendium.nimble.features.Item.other';
const NAMES: Record<string, string> = { [EMPOWERED]: 'Empowered', [OTHER]: 'Other' };

interface FakeItem {
	id: string;
	name: string;
	type: string;
	unusable?: string | null;
	flags?: Record<string, Record<string, unknown>>;
	_stats?: { compendiumSource?: string };
	system?: Record<string, unknown>;
	rules?: Map<string, Record<string, unknown>>;
}

function sourceItem(id: string, { uuid = EMPOWERED, keepsNow = true } = {}): FakeItem {
	const rule = { type: 'keepItem', id: 'keep', uuid, keepsNow };
	return { id, name: `Source ${id}`, type: 'feature', rules: new Map([['keep', rule]]) };
}

function hero(items: FakeItem[], started: unknown[] = []) {
	let nextId = 0;
	const actor = {
		type: 'character',
		flags: { [SYSTEM_ID]: { keptItems: started } } as Record<string, Record<string, unknown>>,
		effects: [],
		items,
		createEmbeddedDocuments: vi.fn(async (_type: string, data: FakeItem[], options: unknown) => {
			for (const source of data) {
				const linked = isKeptItemCreate(options);
				items.push({ ...source, id: `kept${nextId++}`, flags: linked ? source.flags : {} });
			}
		}),
		deleteEmbeddedDocuments: vi.fn(async (_type: string, ids: string[]) => {
			for (const id of ids)
				items.splice(
					items.findIndex((item) => item.id === id),
					1,
				);
		}),
		update: vi.fn(async (data: Record<string, unknown>) => {
			actor.flags[SYSTEM_ID]!.keptItems = data[`flags.${SYSTEM_ID}.keptItems`];
		}),
	};
	return actor;
}

const kept = (actor: ReturnType<typeof hero>) =>
	actor.items
		.filter((item) => keptItemLinkOf(item))
		.map((item) => ({ name: item.name, link: keptItemLinkOf(item) }));

const sync = (actor: ReturnType<typeof hero>) => syncKeptItems(actor as never);

function rule(item: FakeItem) {
	return item.rules?.get('keep') as Record<string, unknown>;
}

beforeEach(() => {
	vi.stubGlobal(
		'fromUuid',
		vi.fn(async (uuid: string) =>
			NAMES[uuid]
				? {
						type: 'feature',
						toObject: () => ({ _id: 'packId', name: NAMES[uuid], type: 'feature', system: {} }),
					}
				: null,
		),
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('syncKeptItems', () => {
	it('a grant whose predicate holds gives its item, linked to the source item and the rule', async () => {
		const actor = hero([sourceItem('arcane')]);

		await sync(actor);

		expect(kept(actor)).toEqual([{ name: 'Empowered', link: { item: 'arcane', rule: 'keep' } }]);
	});

	it('a grant that already gave its item gives no second copy', async () => {
		const actor = hero([sourceItem('arcane')]);

		await sync(actor);
		await sync(actor);

		expect(kept(actor)).toHaveLength(1);
	});

	it('a grant whose predicate stops holding takes its item away', async () => {
		const source = sourceItem('arcane');
		const actor = hero([source]);
		await sync(actor);

		rule(source).keepsNow = false;
		await sync(actor);

		expect(kept(actor)).toEqual([]);
	});

	it('a grant whose source item leaves takes its item away', async () => {
		const actor = hero([sourceItem('arcane')]);
		await sync(actor);

		actor.items.splice(0, 1);
		await sync(actor);

		expect(kept(actor)).toEqual([]);
	});

	it('an item the player deletes stays deleted while its grant runs', async () => {
		const actor = hero([sourceItem('arcane')]);
		await sync(actor);

		actor.items.splice(
			actor.items.findIndex((item) => keptItemLinkOf(item)),
			1,
		);
		await sync(actor);

		expect(kept(actor)).toEqual([]);
	});

	it('an item the player deleted comes back when its grant starts again', async () => {
		const source = sourceItem('arcane');
		const actor = hero([source]);
		await sync(actor);
		actor.items.splice(
			actor.items.findIndex((item) => keptItemLinkOf(item)),
			1,
		);
		await sync(actor);

		rule(source).keepsNow = false;
		await sync(actor);
		rule(source).keepsNow = true;
		await sync(actor);

		expect(kept(actor)).toEqual([{ name: 'Empowered', link: { item: 'arcane', rule: 'keep' } }]);
	});

	it('a grant edited to name another item swaps the item', async () => {
		const source = sourceItem('arcane');
		const actor = hero([source]);
		await sync(actor);

		rule(source).uuid = OTHER;
		await sync(actor);

		expect(kept(actor)).toEqual([{ name: 'Other', link: { item: 'arcane', rule: 'keep' } }]);
	});

	it('an Unusable source item gives nothing and takes its item away', async () => {
		const source = sourceItem('arcane');
		const actor = hero([source]);
		await sync(actor);

		source.unusable = UNUSABLE_REASON;
		await sync(actor);

		expect(kept(actor)).toEqual([]);
	});
});
