import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { UNUSABLE_REASON } from '../../actorTransformation/unusableReason.js';
import { grantedSpellLinkOf, isGrantedSpellCreate } from '../grantedSpellLink.js';
import { syncGrantedSpells } from '../syncGrantedSpells.js';

const LIGHT = 'Compendium.nimble.spells.Item.light';
const FLY = 'Compendium.nimble.spells.Item.fly';
const NAMES: Record<string, string> = { [LIGHT]: 'Light', [FLY]: 'Fly' };

interface FakeItem {
	id: string;
	name: string;
	type: string;
	unusable?: string | null;
	flags?: Record<string, Record<string, unknown>>;
	system?: Record<string, unknown>;
	rules?: Map<string, Record<string, unknown>>;
}

function sourceItem(
	id: string,
	{ uuids = [LIGHT], grantsNow = true, unusable = null as string | null } = {},
): FakeItem {
	const rule = { type: 'grantSpells', id: 'grant', grantsNow, uuids, schools: [], tiers: [0] };
	return { id, name: `Shield ${id}`, type: 'object', unusable, rules: new Map([['grant', rule]]) };
}

function hero(items: FakeItem[], started: unknown[] = []) {
	let nextId = 0;
	const actor = {
		type: 'character',
		flags: { [SYSTEM_ID]: { spellGrants: started } } as Record<string, Record<string, unknown>>,
		effects: [],
		items,
		createEmbeddedDocuments: vi.fn(async (_type: string, data: FakeItem[], options: unknown) => {
			for (const source of data) {
				const kept = isGrantedSpellCreate(options);
				items.push({ ...source, id: `spell${nextId++}`, flags: kept ? source.flags : {} });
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
			actor.flags[SYSTEM_ID]!.spellGrants = data[`flags.${SYSTEM_ID}.spellGrants`];
		}),
	};
	return actor;
}

const spells = (actor: ReturnType<typeof hero>) =>
	actor.items
		.filter((item) => item.type === 'spell')
		.map((item) => ({ name: item.name, link: grantedSpellLinkOf(item) }));

const sync = (actor: ReturnType<typeof hero>) => syncGrantedSpells(actor as never);

beforeEach(() => {
	vi.stubGlobal(
		'fromUuid',
		vi.fn(async (uuid: string) =>
			NAMES[uuid]
				? {
						type: 'spell',
						toObject: () => ({ _id: 'packId', name: NAMES[uuid], type: 'spell', system: {} }),
					}
				: null,
		),
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('syncGrantedSpells', () => {
	it('a grant that starts adds its spell, linked to the item and the rule', async () => {
		const actor = hero([sourceItem('shield')]);

		await sync(actor);

		expect(spells(actor)).toEqual([{ name: 'Light', link: { item: 'shield', rule: 'grant' } }]);
	});

	it('the Granted Spell keeps the compendium spell as its source', async () => {
		const actor = hero([sourceItem('shield')]);

		await sync(actor);

		const [, data] = actor.createEmbeddedDocuments.mock.calls[0]!;
		expect(data[0]).toMatchObject({ _stats: { compendiumSource: LIGHT } });
		expect(data[0]).not.toHaveProperty('_id');
	});

	it('a second sync adds nothing more', async () => {
		const actor = hero([sourceItem('shield')]);

		await sync(actor);
		await sync(actor);

		expect(spells(actor)).toHaveLength(1);
	});

	it('a grant that ends deletes its Granted Spells', async () => {
		const shield = sourceItem('shield');
		const actor = hero([shield]);
		await sync(actor);

		shield.rules!.get('grant')!.grantsNow = false;
		await sync(actor);

		expect(spells(actor)).toEqual([]);
	});

	it('a grant that ends and starts again adds its spell again', async () => {
		const shield = sourceItem('shield');
		const actor = hero([shield]);
		await sync(actor);

		shield.rules!.get('grant')!.grantsNow = false;
		await sync(actor);
		shield.rules!.get('grant')!.grantsNow = true;
		await sync(actor);

		expect(spells(actor)).toHaveLength(1);
	});

	it('the Granted Spells of an item that left the hero are deleted', async () => {
		const actor = hero([sourceItem('shield')]);
		await sync(actor);

		actor.items.splice(0, 1);
		await sync(actor);

		expect(spells(actor)).toEqual([]);
	});

	it('a Granted Spell deleted by hand stays deleted while the grant runs', async () => {
		const actor = hero([sourceItem('shield')]);
		await sync(actor);

		actor.items.splice(
			actor.items.findIndex((item) => item.type === 'spell'),
			1,
		);
		await sync(actor);

		expect(spells(actor)).toEqual([]);
	});

	it('a spell the hero added by hand is never changed, and the grant adds its own row', async () => {
		const own: FakeItem = { id: 'ownLight', name: 'Light', type: 'spell', flags: {} };
		const shield = sourceItem('shield');
		const actor = hero([own, shield]);

		await sync(actor);
		shield.rules!.get('grant')!.grantsNow = false;
		await sync(actor);

		expect(actor.items).toContain(own);
		expect(spells(actor)).toEqual([{ name: 'Light', link: null }]);
	});

	it('two sources of the same spell give two rows', async () => {
		const actor = hero([
			sourceItem('wandA', { uuids: [FLY] }),
			sourceItem('wandB', { uuids: [FLY] }),
		]);

		await sync(actor);

		expect(spells(actor).map(({ link }) => link?.item)).toEqual(['wandA', 'wandB']);
	});

	it('an Unusable item grants nothing, and its spell comes back when it is usable', async () => {
		const shield = sourceItem('shield');
		const actor = hero([shield]);
		await sync(actor);

		shield.unusable = UNUSABLE_REASON;
		await sync(actor);
		expect(spells(actor)).toEqual([]);

		shield.unusable = null;
		await sync(actor);
		expect(spells(actor)).toHaveLength(1);
	});

	it('a spell that cannot be found is left out', async () => {
		const actor = hero([
			sourceItem('shield', { uuids: ['Compendium.nimble.spells.Item.gone', LIGHT] }),
		]);

		await sync(actor);

		expect(spells(actor).map(({ name }) => name)).toEqual(['Light']);
	});

	it('a grant that found no spell tries again at the next sync', async () => {
		const actor = hero([sourceItem('shield', { uuids: ['Compendium.nimble.spells.Item.later'] })]);
		await sync(actor);
		expect(spells(actor)).toEqual([]);

		NAMES['Compendium.nimble.spells.Item.later'] = 'Later';
		await sync(actor);

		expect(spells(actor).map(({ name }) => name)).toEqual(['Later']);
		delete NAMES['Compendium.nimble.spells.Item.later'];
	});

	describe('an edit of a running grant', () => {
		const ruleOf = (item: FakeItem) => item.rules!.get('grant')!;
		const names = (actor: ReturnType<typeof hero>) => spells(actor).map(({ name }) => name);

		it('that names another spell swaps the Granted Spell at once', async () => {
			const shield = sourceItem('shield');
			const actor = hero([shield]);
			await sync(actor);

			ruleOf(shield).uuids = [FLY];
			await sync(actor);

			expect(spells(actor)).toEqual([{ name: 'Fly', link: { item: 'shield', rule: 'grant' } }]);
		});

		it('that drops one of two spells deletes only that one', async () => {
			const shield = sourceItem('shield', { uuids: [LIGHT, FLY] });
			const actor = hero([shield]);
			await sync(actor);

			ruleOf(shield).uuids = [FLY];
			await sync(actor);

			expect(names(actor)).toEqual(['Fly']);
		});

		it('that adds a spell keeps a hand delete of a spell it still names', async () => {
			const shield = sourceItem('shield');
			const actor = hero([shield]);
			await sync(actor);
			actor.items.splice(
				actor.items.findIndex((item) => item.type === 'spell'),
				1,
			);

			ruleOf(shield).uuids = [LIGHT, FLY];
			await sync(actor);

			expect(names(actor)).toEqual(['Fly']);
		});

		it('that changes nothing about the spells adds nothing', async () => {
			const shield = sourceItem('shield');
			const actor = hero([shield]);
			await sync(actor);
			actor.items.splice(
				actor.items.findIndex((item) => item.type === 'spell'),
				1,
			);

			ruleOf(shield).label = 'Bright shield';
			await sync(actor);

			expect(names(actor)).toEqual([]);
		});
	});

	it('a Granted Spell from a class feature stays, also when its feature is gone', async () => {
		const dragonform: FakeItem = {
			id: 'dragonform',
			name: 'Dragonform',
			type: 'spell',
			flags: {
				[SYSTEM_ID]: { grantedSpell: { item: 'enveloped', rule: 'grant', stays: true } },
			},
		};
		const actor = hero([dragonform]);

		await sync(actor);

		expect(spells(actor)).toEqual([
			{ name: 'Dragonform', link: { item: 'enveloped', rule: 'grant', stays: true } },
		]);
		expect(actor.deleteEmbeddedDocuments).not.toHaveBeenCalled();
	});

	it('a creature that is not a hero gets no Granted Spells', async () => {
		const actor = { ...hero([sourceItem('shield')]), type: 'npc' };

		await sync(actor);

		expect(actor.createEmbeddedDocuments).not.toHaveBeenCalled();
	});
});
