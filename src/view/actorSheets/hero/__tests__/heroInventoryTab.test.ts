import { describe, expect, it } from 'vitest';
import {
	blankHero,
	containerHero,
	heroContext,
	objectItem,
} from '../../../../../tests/fixtures/actorSheets/heroFixtures.ts';
import { heroInventoryTab } from '../heroInventoryTab.ts';
import type { HeroSheetContext } from '../heroSource.ts';

const INV = 'NIMBLE.actorSheet.hero.inventory';

const layout = (view: ReturnType<typeof heroInventoryTab>) =>
	view.groups.map((group) => [
		group.label,
		group.rows.map((row) => (row.indent ? `  ${row.name}` : row.name)),
	]);

const rowOf = (view: ReturnType<typeof heroInventoryTab>, id: string) => {
	const row = view.groups.flatMap((group) => group.rows).find((entry) => entry.id === id);
	if (!row) throw new Error(`no row ${id}`);
	return row;
};

describe('heroInventoryTab', () => {
	it('groups the objects by type, shields with the armor, A to Z, stored rows under their container', () => {
		const view = heroInventoryTab(containerHero(), heroContext());

		expect(layout(view)).toEqual([
			['NIMBLE.objectTypeHeadings.weapon', ['Longsword']],
			['NIMBLE.objectTypeHeadings.armor', ['Leather Armor', 'Wooden Shield']],
			['NIMBLE.objectTypeHeadings.consumable', ['Healing Potion']],
			['NIMBLE.objectTypeHeadings.misc', ['Backpack', '  Rations', '  Rope', 'Pouch', 'Torch']],
		]);
	});

	it('shows the capacity of a container in the uses spot, or Empty', () => {
		const view = heroInventoryTab(containerHero(), heroContext());

		expect(rowOf(view, 'backpack').cost.text).toBe(`${INV}.capacity {"used":"6","capacity":"10"}`);
		expect(rowOf(view, 'pouch').cost.text).toBe(`${INV}.empty`);
		expect(rowOf(view, 'backpack').summaryTone).toBeUndefined();
	});

	it('warns when a container is over its capacity, and lets you go on', () => {
		const hero = containerHero({
			system: { inventory: { containerCapacityUsage: { backpack: 12 } } },
		});
		const row = rowOf(heroInventoryTab(hero, heroContext()), 'backpack');

		expect(row.summary).toBe(`${INV}.overCapacity {"used":"12","capacity":"10"}`);
		expect(row.summaryTone).toBe('warn');
		expect(row.use).toMatchObject({
			kind: 'act',
			intent: { kind: 'activate', itemId: 'backpack' },
		});
	});

	it('shows a count on every object that is not a container', () => {
		const view = heroInventoryTab(containerHero(), heroContext());
		const quantityField = (id: string) =>
			rowOf(view, id).fields.find((field) => field.kind === 'quantity');

		expect(rowOf(view, 'torch').cost).toEqual({
			text: `${INV}.quantity {"count":"3"}`,
			uses: [],
			free: undefined,
			actionsSpent: undefined,
			actions: undefined,
			pool: undefined,
		});
		expect(quantityField('torch')).toEqual({
			kind: 'quantity',
			itemId: 'torch',
			label: `${INV}.quantityOf {"name":"Torch"}`,
			value: 3,
		});
		expect(quantityField('rations')).toMatchObject({ kind: 'quantity', value: 5 });
		expect(quantityField('rope')).toEqual({
			kind: 'quantity',
			itemId: 'rope',
			label: `${INV}.quantityOf {"name":"Rope"}`,
			value: 1,
		});
		expect(quantityField('leather')).toMatchObject({ kind: 'quantity', value: 1 });
		expect(quantityField('potion')).toMatchObject({ kind: 'quantity', value: 2 });
		expect(rowOf(view, 'rope').cost.text).toBeUndefined();
		expect(rowOf(view, 'leather').cost.text).toBeUndefined();
		expect(rowOf(view, 'potion').cost.text).toBe(`${INV}.quantity {"count":"2"}`);
		expect(quantityField('backpack')).toBeUndefined();
	});

	it('gives the EQUIP tag to weapons, armor, shields and objects with rules, never to a stored object', () => {
		const view = heroInventoryTab(containerHero(), heroContext());

		expect(rowOf(view, 'longsword').equip).toEqual({
			on: true,
			intent: { kind: 'toggleEquip', itemId: 'longsword' },
		});
		expect(rowOf(view, 'leather').equip?.on).toBe(true);
		expect(rowOf(view, 'shield').equip?.on).toBe(false);
		expect(rowOf(view, 'torch').equip).toBeUndefined();
		expect(rowOf(view, 'rope').equip).toBeUndefined();
	});

	it('gives a ring with rules the EQUIP tag', () => {
		const hero = containerHero();
		const ring = { ...hero.items.find((item) => item.id === 'torch')!, id: 'ring', name: 'Ring' };
		ring.rules = [{ id: 'r', type: 'armorClass', active: true, fields: {} }];
		hero.items.push(ring);

		expect(rowOf(heroInventoryTab(hero, heroContext()), 'ring').equip?.on).toBe(false);
	});

	it('offers Loose and each other container in Store in, and none for a container', () => {
		const view = heroInventoryTab(containerHero(), heroContext());

		expect(rowOf(view, 'rope').storeIn).toEqual({
			itemId: 'rope',
			label: `${INV}.storeIn {"name":"Rope"}`,
			value: 'backpack',
			options: [
				{ value: '', label: `${INV}.loose` },
				{ value: 'backpack', label: 'Backpack' },
				{ value: 'pouch', label: 'Pouch' },
			],
		});
		expect(rowOf(view, 'torch').storeIn?.value).toBe('');
		expect(rowOf(view, 'backpack').storeIn).toBeUndefined();
	});

	it('stores a drop on a container row in it, and a drop on a stored row in its container', () => {
		const view = heroInventoryTab(containerHero(), heroContext());

		expect(rowOf(view, 'backpack').dropInto).toBe('backpack');
		expect(rowOf(view, 'rope').dropInto).toBe('backpack');
		expect(rowOf(view, 'torch').dropInto).toBe('');
	});

	it('says that the objects in a container go back to the inventory when you delete it', () => {
		const view = heroInventoryTab(containerHero(), heroContext());

		expect(rowOf(view, 'backpack').remove).toEqual({
			label: 'NIMBLE.actorSheet.shared.deleteName {"name":"Backpack"}',
			question: 'NIMBLE.containers.deleteStocked {"container":"Backpack","count":"2"}',
			confirmLabel: 'NIMBLE.actorSheet.shared.delete',
			intent: { kind: 'deleteItem', itemId: 'backpack' },
		});
		expect(rowOf(view, 'pouch').remove?.question).toBe(
			'NIMBLE.actorSheet.shared.deleteQuestion {"name":"Pouch"}',
		);
	});

	it('gives the coins, gold first, and the slots with a warning when over the limit', () => {
		const view = heroInventoryTab(containerHero(), heroContext());
		expect(view.coins).toEqual([
			{
				coin: 'gp',
				label: 'NIMBLE.currencyAbbreviations.gp',
				name: `${INV}.coin {"coin":"NIMBLE.currencyAbbreviations.gp"}`,
				value: 12,
			},
			{
				coin: 'sp',
				label: 'NIMBLE.currencyAbbreviations.sp',
				name: `${INV}.coin {"coin":"NIMBLE.currencyAbbreviations.sp"}`,
				value: 4,
			},
			{
				coin: 'cp',
				label: 'NIMBLE.currencyAbbreviations.cp',
				name: `${INV}.coin {"coin":"NIMBLE.currencyAbbreviations.cp"}`,
				value: 30,
			},
		]);
		expect(view.slots).toEqual({
			text: `${INV}.slots {"used":"9","total":"13"}`,
			label: `${INV}.slotsLabel`,
			over: null,
		});

		const over = heroInventoryTab(
			containerHero({ system: { inventory: { usedSlots: 14 } } }),
			heroContext(),
		);
		expect(over.slots?.over).toBe(`${INV}.overSlots {"used":"14","total":"13"}`);
	});

	it('hides the slots when the hero does not track them', () => {
		const view = heroInventoryTab(
			containerHero({ flags: { trackInventorySlots: false } }),
			heroContext(),
		);

		expect(view.slots).toBeNull();
	});

	it('creates an object, and says so when the hero carries none', () => {
		const view = heroInventoryTab(blankHero(), heroContext());

		expect(view.createObject.intent).toEqual({ kind: 'createItem', itemType: 'object' });
		expect(view.empty).toBe(`${INV}.none`);
		expect(view.groups).toEqual([]);
	});
});

function partyContext(overrides: Partial<HeroSheetContext['party']> = {}): HeroSheetContext {
	return heroContext({
		party: {
			currency: { gp: 40, sp: 2, cp: 1 },
			items: [
				objectItem('torch', 'Torch', { quantity: 3, objectSizeType: 'stackable' }),
				objectItem('backpack', 'Backpack', { capacity: 10 }),
				objectItem('rope', 'Rope', { containerId: 'backpack' }),
				objectItem('sack', 'Sack', { capacity: 4 }),
			],
			characters: [
				{ id: 'bob', name: 'Bob' },
				{ id: 'cara', name: 'Cara' },
			],
			canGive: true,
			canTake: true,
			...overrides,
		},
	});
}

describe('the party inventory', () => {
	it('shows the shared coins and objects, with no slot limit', () => {
		const view = heroInventoryTab(containerHero(), partyContext(), { party: true });

		expect(view.party).toBe(true);
		expect(view.mineLabel).toBe(`${INV}.mine`);
		expect(view.partyLabel).toBe(`${INV}.party`);
		expect(view.currencyGive?.label).toBe(`${INV}.moveCurrency`);
		expect(view.currencyGive?.move?.entries.map((entry) => entry.id)).toEqual(['mine']);
		expect(view.currencyGive?.give?.entries.map((entry) => entry.id)).toEqual(['bob', 'cara']);
		expect(view.coins.map((coin) => [coin.coin, coin.value])).toEqual([
			['gp', 40],
			['sp', 2],
			['cp', 1],
		]);
		expect(view.coinsLocked).toBe(false);
		expect(view.slots).toBeNull();
		expect(view.createObject.intent).toEqual({ kind: 'createItem', itemType: 'object' });
		expect(view.empty).toBeNull();
		expect(layout(view)).toEqual([
			['NIMBLE.objectTypeHeadings.misc', ['Backpack', '  Rope', 'Sack', 'Torch']],
		]);
	});

	it('shows an empty party inventory, and locks the coins when this user cannot take from it', () => {
		const empty = heroInventoryTab(
			containerHero(),
			partyContext({ items: [], characters: [], currency: { gp: 0, sp: 0, cp: 0 } }),
			{ party: true },
		);
		expect(empty.empty).toBe(`${INV}.partyEmpty`);
		expect(empty.groups).toEqual([]);

		const locked = heroInventoryTab(containerHero(), partyContext({ canTake: false }), {
			party: true,
		});
		expect(locked.coinsLocked).toBe(true);
		expect(locked.currencyGive?.move).toBeNull();
		expect(locked.currencyGive?.give?.entries.map((entry) => entry.id)).toEqual([
			'containerHero0001',
			'bob',
			'cara',
		]);
		expect(rowOf(locked, 'torch').share?.move).toBeNull();
		expect(rowOf(locked, 'torch').share?.give?.entries.map((entry) => entry.id)).toEqual([
			'bob',
			'cara',
		]);
	});

	it('offers Move to my inventory and Give to, and does not equip or edit a party inventory row', () => {
		const torch = rowOf(
			heroInventoryTab(containerHero(), partyContext(), { party: true }),
			'torch',
		);
		const destination = { kind: 'actor' as const, actorId: 'containerHero0001' };

		expect(torch.use).toBeNull();
		expect(torch.choice).toBeNull();
		expect(torch.edit).toBeNull();
		expect(torch.drag).toBeNull();
		expect(torch.equip).toBeUndefined();
		expect(torch.storeIn).toBeUndefined();
		expect(torch.dropInto).toBeUndefined();
		expect(torch.remove).toBeUndefined();
		expect(torch.fields).toEqual([
			{
				kind: 'quantity',
				itemId: 'torch',
				label: `${INV}.quantityOf {"name":"Torch"}`,
				value: 3,
				party: true,
			},
		]);
		expect(torch.share).toEqual({
			label: `${INV}.actions {"name":"Torch"}`,
			move: {
				label: `${INV}.moveTo`,
				entries: [
					{
						id: 'mine',
						label: `${INV}.mine`,
						intent: {
							kind: 'transferObject',
							itemId: 'torch',
							source: 'party',
							sourceActorId: 'containerHero0001',
							destination,
						},
					},
				],
			},
			give: {
				label: `${INV}.giveTo`,
				entries: [
					{
						id: 'bob',
						label: 'Bob',
						intent: {
							kind: 'transferObject',
							itemId: 'torch',
							source: 'party',
							sourceActorId: 'containerHero0001',
							destination: { kind: 'actor', actorId: 'bob' },
						},
					},
					{
						id: 'cara',
						label: 'Cara',
						intent: {
							kind: 'transferObject',
							itemId: 'torch',
							source: 'party',
							sourceActorId: 'containerHero0001',
							destination: { kind: 'actor', actorId: 'cara' },
						},
					},
				],
			},
		});
	});

	it('indents what a container holds, and skips the capacity numbers', () => {
		const view = heroInventoryTab(containerHero(), partyContext(), { party: true });

		expect(rowOf(view, 'rope').indent).toBe(true);
		expect(rowOf(view, 'backpack').cost.text).toBeUndefined();
		expect(rowOf(view, 'backpack').summary).toBeUndefined();
		expect(rowOf(view, 'sack').cost.text).toBe(`${INV}.empty`);
	});

	it('offers Move to party inventory and Give to on the character sheet', () => {
		const torch = rowOf(heroInventoryTab(containerHero(), partyContext()), 'torch');

		expect(torch.share?.move).toEqual({
			label: `${INV}.moveTo`,
			entries: [
				{
					id: 'party',
					label: `${INV}.party`,
					intent: {
						kind: 'transferObject',
						itemId: 'torch',
						source: 'actor',
						sourceActorId: 'containerHero0001',
						destination: { kind: 'party' },
					},
				},
				{
					id: 'backpack',
					label: 'Backpack',
					intent: { kind: 'storeIn', itemId: 'torch', containerId: 'backpack' },
				},
				{
					id: 'pouch',
					label: 'Pouch',
					intent: { kind: 'storeIn', itemId: 'torch', containerId: 'pouch' },
				},
			],
		});
		expect(
			rowOf(heroInventoryTab(containerHero(), partyContext()), 'rope').share?.move?.entries.map(
				(entry) => entry.id,
			),
		).toEqual(['party', 'pouch']);
		expect(torch.share?.give?.entries.map((entry) => entry.id)).toEqual(['bob', 'cara']);
		expect(torch.use).not.toBeNull();
		expect(
			rowOf(heroInventoryTab(containerHero(), partyContext()), 'backpack').share?.move?.entries.map(
				(entry) => entry.id,
			),
		).toEqual(['party']);
	});

	it('gives an owned object to another character', () => {
		const torch = rowOf(heroInventoryTab(containerHero(), partyContext()), 'torch');

		expect(torch.share?.move?.entries.map((entry) => entry.id)).toEqual([
			'party',
			'backpack',
			'pouch',
		]);
		expect(torch.share?.give?.entries.map((entry) => entry.id)).toEqual(['bob', 'cara']);
		expect(
			heroInventoryTab(containerHero(), partyContext()).currencyGive?.give?.entries.map(
				(entry) => entry.id,
			),
		).toEqual(['bob', 'cara']);
	});

	it('lets any player give an object out of the party inventory', () => {
		const view = heroInventoryTab(containerHero(), partyContext({ canTake: false }), {
			party: true,
		});
		const torch = rowOf(view, 'torch');

		expect(torch.share?.move).toBeNull();
		expect(torch.share?.give?.entries.map((entry) => entry.id)).toEqual(['bob', 'cara']);
		expect(view.currencyGive?.move).toBeNull();
		expect(view.currencyGive?.give?.entries.map((entry) => entry.id)).toEqual([
			'containerHero0001',
			'bob',
			'cara',
		]);
	});

	it('does not move an object off a character this player does not own', () => {
		const torch = rowOf(
			heroInventoryTab(containerHero(), partyContext({ canGive: false })),
			'torch',
		);

		expect(torch.share).toBeUndefined();
	});

	it('gives party coins to the open character when this user cannot take them', () => {
		const view = heroInventoryTab(containerHero(), partyContext({ canTake: false }), {
			party: true,
		});

		expect(view.currencyGive?.move).toBeNull();
		expect(view.currencyGive?.give?.entries.map((entry) => entry.id)).toEqual([
			'containerHero0001',
			'bob',
			'cara',
		]);
	});

	it('hides the menu when this user cannot move the object', () => {
		const own = heroInventoryTab(containerHero(), partyContext({ canGive: false }));
		expect(rowOf(own, 'torch').share).toBeUndefined();

		const mine = heroInventoryTab(containerHero(), partyContext({ characters: [] }), {
			party: true,
		});
		expect(rowOf(mine, 'torch').share).toEqual({
			label: `${INV}.actions {"name":"Torch"}`,
			move: {
				label: `${INV}.moveTo`,
				entries: [
					{
						id: 'mine',
						label: `${INV}.mine`,
						intent: {
							kind: 'transferObject',
							itemId: 'torch',
							source: 'party',
							sourceActorId: 'containerHero0001',
							destination: { kind: 'actor', actorId: 'containerHero0001' },
						},
					},
				],
			},
			give: null,
		});
	});
});

describe('My Inventory while transformed', () => {
	const transformed = (...unusable: string[]) => {
		const hero = containerHero({ form: { name: 'Owl', canEnd: true } });
		hero.items = hero.items.map((item) =>
			unusable.includes(item.id) ? { ...item, unusable: true } : item,
		);
		return hero;
	};

	it('moves the Unusable objects to a group at the bottom; what an Unusable container holds stays in the list', () => {
		const view = heroInventoryTab(transformed('longsword', 'backpack', 'rope'), partyContext());

		expect(layout(view)).toEqual([
			['NIMBLE.objectTypeHeadings.armor', ['Leather Armor', 'Wooden Shield']],
			['NIMBLE.objectTypeHeadings.consumable', ['Healing Potion', 'Rations']],
			['NIMBLE.objectTypeHeadings.misc', ['Pouch', 'Torch']],
		]);
		expect(view.unusable?.note).toBe(
			`NIMBLE.actorSheet.shared.unusable.many.objects {"count":"3"}`,
		);
		expect(view.unusable?.rows.map((row) => row.name)).toEqual(['Longsword', 'Backpack', 'Rope']);
		expect(rowOf(view, 'rations').facts).toContainEqual([`${INV}.facts.storedIn`, 'Backpack']);
	});

	it('has no use on an Unusable object, and equip, edit, delete, Move to and Give to work as before', () => {
		const view = heroInventoryTab(transformed('longsword', 'backpack'), partyContext());
		const [sword, backpack] = view.unusable?.rows ?? [];

		expect(sword).toMatchObject({
			use: null,
			equip: { on: true, intent: { kind: 'toggleEquip', itemId: 'longsword' } },
			edit: { kind: 'openItem', itemId: 'longsword' },
			remove: { intent: { kind: 'deleteItem', itemId: 'longsword' } },
		});
		expect(sword.share?.give?.entries.map((entry) => entry.label)).toEqual(['Bob', 'Cara']);
		expect(sword.share?.move?.entries.map((entry) => entry.id)).toContain('party');
		expect(backpack.cost.text).toBe(`${INV}.capacity {"used":"6","capacity":"10"}`);
	});

	it('still counts the slots of the Unusable objects, which the hero still carries', () => {
		const view = heroInventoryTab(transformed('longsword', 'backpack'), heroContext());

		expect(view.slots?.text).toBe(`${INV}.slots {"used":"9","total":"13"}`);
	});

	it('has no group on the Party Inventory tab, nor after the Form', () => {
		expect(
			heroInventoryTab(transformed('longsword'), partyContext(), { party: true }).unusable,
		).toBe(null);
		const after = heroInventoryTab(containerHero(), heroContext());
		expect(after.unusable).toBe(null);
		expect(layout(after)[3]).toEqual([
			'NIMBLE.objectTypeHeadings.misc',
			['Backpack', '  Rations', '  Rope', 'Pouch', 'Torch'],
		]);
	});
});
