import { describe, expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import { emptyPartyInventory } from '../../../settings/partyInventorySetting.ts';
import {
	ensurePartyInventoryHolder,
	hidePartyInventoryHolder,
	partyInventoryActorData,
	partyInventoryIdentity,
	partyInventoryStoredName,
} from '../partyInventoryHolder.ts';

const world = game as unknown as { actors: unknown; user: unknown };

describe('hidePartyInventoryHolder', () => {
	it('leaves the party inventory actor out of the actors sidebar', () => {
		const previous = world.actors;
		const hero = { name: 'Ada', getFlag: () => undefined };
		const holder = {
			name: 'Party Inventory',
			getFlag: (scope: string, key: string) =>
				scope === SYSTEM_ID && key === 'partyInventoryHolder',
		};
		const contents = [hero, holder];
		const collection = {
			shown: contents,
			_getVisibleTreeContents: () => contents,
			initializeTree() {
				this.shown = this._getVisibleTreeContents();
			},
		};
		world.actors = collection;
		try {
			hidePartyInventoryHolder();
			expect(collection.shown).toEqual([hero]);
			collection.initializeTree();
			expect(collection.shown).toEqual([hero]);
		} finally {
			world.actors = previous;
		}
	});
});

describe('partyInventoryActorData', () => {
	it('creates an empty party inventory actor that every player owns', () => {
		expect(partyInventoryActorData({ default: 3 })).toEqual({
			name: 'Party Inventory',
			type: 'partyInventory',
			ownership: { default: 3 },
			flags: {
				[SYSTEM_ID]: {
					partyInventoryHolder: true,
					partyInventory: emptyPartyInventory(),
				},
			},
		});
	});

	it('names the actor in the language of this client', () => {
		const i18n = game.i18n as { localize: (key: string) => string };
		const original = i18n.localize;
		i18n.localize = (key: string) =>
			key === 'NIMBLE.actorSheet.hero.inventory.party' ? 'Inventaire' : original(key);
		try {
			expect(partyInventoryActorData({ default: 3 }).name).toBe('Inventaire');
		} finally {
			i18n.localize = original;
		}
	});
});

describe('partyInventoryIdentity', () => {
	it('gives a party inventory actor the party name when it still has another name', () => {
		expect(partyInventoryIdentity({ type: 'partyInventory', name: 'Goblin' })).toEqual({
			name: partyInventoryStoredName(),
		});
	});

	it('leaves a party inventory actor that already has the party name', () => {
		expect(
			partyInventoryIdentity({ type: 'partyInventory', name: partyInventoryStoredName() }),
		).toBeNull();
	});
});

describe('ensurePartyInventoryHolder', () => {
	const actorClass = Actor as unknown as {
		create?: (data: unknown) => Promise<unknown>;
	};

	it('creates an empty holder when none exists', async () => {
		const previousActors = world.actors;
		const previousUser = world.user;
		const actorCreate = actorClass.create;
		const created: unknown[] = [];
		world.user = { isGM: true };
		world.actors = [];
		actorClass.create = async (data: unknown) => {
			created.push(data);
			return { id: 'party' };
		};
		try {
			await ensurePartyInventoryHolder();
			expect(created).toEqual([partyInventoryActorData({ default: 3 })]);
		} finally {
			world.actors = previousActors;
			world.user = previousUser;
			actorClass.create = actorCreate;
		}
	});

	it('leaves a flagged creature alone', async () => {
		const previousActors = world.actors;
		const previousUser = world.user;
		const actorCreate = actorClass.create;
		const created: unknown[] = [];
		let deleted = false;
		const npc = {
			type: 'npc',
			name: 'Goblin',
			getFlag: (scope: string, key: string) =>
				scope === SYSTEM_ID && key === 'partyInventoryHolder',
			delete: async () => {
				deleted = true;
			},
			update: async () => {
				throw new Error('renamed');
			},
		};
		world.user = { isGM: true };
		world.actors = [npc];
		actorClass.create = async (data: unknown) => {
			created.push(data);
			return { id: 'party' };
		};
		try {
			await ensurePartyInventoryHolder();
			expect(created).toHaveLength(0);
			expect(deleted).toBe(false);
		} finally {
			world.actors = previousActors;
			world.user = previousUser;
			actorClass.create = actorCreate;
		}
	});

	it('rejects when creating the holder fails, and deletes nothing', async () => {
		const previousActors = world.actors;
		const previousUser = world.user;
		const actorCreate = actorClass.create;
		world.user = { isGM: true };
		world.actors = [];
		actorClass.create = async () => {
			throw new Error('create failed');
		};
		try {
			await expect(ensurePartyInventoryHolder()).rejects.toThrow('create failed');
		} finally {
			world.actors = previousActors;
			world.user = previousUser;
			actorClass.create = actorCreate;
		}
	});

	it('renames a party inventory actor without deleting it', async () => {
		const previousActors = world.actors;
		const previousUser = world.user;
		const actorCreate = actorClass.create;
		const updates: unknown[] = [];
		let deleted = false;
		const holder = {
			type: 'partyInventory',
			name: 'Goblin',
			img: 'icons/svg/mystery-man.svg',
			getFlag: (scope: string, key: string) =>
				scope === SYSTEM_ID && key === 'partyInventoryHolder',
			update: async (data: unknown) => {
				updates.push(data);
			},
			delete: async () => {
				deleted = true;
			},
		};
		world.user = { isGM: true };
		world.actors = [holder];
		actorClass.create = async () => {
			throw new Error('created');
		};
		try {
			await ensurePartyInventoryHolder();
			expect(updates).toEqual([{ name: 'Party Inventory' }]);
			expect(deleted).toBe(false);
		} finally {
			world.actors = previousActors;
			world.user = previousUser;
			actorClass.create = actorCreate;
		}
	});
});
