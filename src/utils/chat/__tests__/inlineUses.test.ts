import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { installExpandObject } from '../../../../tests/fixtures/inlineUse.js';
import {
	addInlineUse,
	cardOf,
	everyCard,
	forgetInlineUses,
	hostOfInlineUse,
	isInlineUse,
	registerInlineUses,
	syncInlineUses,
	writeInlineUse,
} from '../inlineUses.js';

type Globals = Record<string, any>;
const globals = globalThis as Globals;

interface TestHost {
	id: string;
	flags: Record<string, any>;
	canUserModify: (user: unknown, action: string) => boolean;
	update: ReturnType<typeof vi.fn>;
}

const useSource = (id: string, extra: Record<string, unknown> = {}) => ({
	_id: id,
	type: 'feature',
	author: 'player1',
	system: { actorName: 'Tessa', activation: { effects: [] } },
	flags: {},
	...extra,
});

function deepMerge(target: Record<string, any>, source: Record<string, any>): Record<string, any> {
	const out = { ...target };
	for (const [key, value] of Object.entries(source)) {
		const isObject =
			value && typeof value === 'object' && !Array.isArray(value) && value.constructor === Object;
		out[key] =
			isObject && out[key] && typeof out[key] === 'object' ? deepMerge(out[key], value) : value;
	}
	return out;
}

function makeHost(id: string, uses: Record<string, unknown> = {}, canModify = true): TestHost {
	const host: TestHost = {
		id,
		flags: { [SYSTEM_ID]: { inlineUses: uses } },
		canUserModify: () => canModify,
		update: vi.fn(async (changes: Record<string, any>) => {
			await new Promise((resolve) => setTimeout(resolve, 1));
			const stored = host.flags[SYSTEM_ID].inlineUses;
			const incoming = changes.flags[SYSTEM_ID].inlineUses;
			host.flags = {
				[SYSTEM_ID]: { inlineUses: deepMerge(stored, incoming) },
			};
		}),
	};
	return host;
}

/** A chat message document as Foundry has it: its id is the `_id` of its data. */
class TestMessage {
	_id = '';

	constructor(data: Record<string, unknown>) {
		Object.assign(this, data);
	}

	get id() {
		return this._id;
	}
}

let messages: Map<string, TestHost>;
let query: ReturnType<typeof vi.fn>;
let queries: Record<string, (data: never) => Promise<unknown>>;
let previous: Record<string, unknown>;
let removeExpand: () => void;

beforeEach(() => {
	removeExpand = installExpandObject();
	forgetInlineUses();
	messages = new Map();
	query = vi.fn(async () => true);
	queries = {};
	previous = { game: globals.game, CONFIG: globals.CONFIG };
	globals.game = {
		...globals.game,
		user: { id: 'player1', isGM: false, isActiveGM: false },
		users: { activeGM: { query } },
		messages: { get: (id: string) => messages.get(id), contents: [] as TestHost[] },
	};
	globals.CONFIG = {
		...globals.CONFIG,
		ChatMessage: { ...globals.CONFIG?.ChatMessage, documentClass: TestMessage },
		queries,
	};
	vi.mocked(Hooks.callAll).mockClear();
});

afterEach(() => {
	removeExpand();
	globals.game = previous.game;
	globals.CONFIG = previous.CONFIG;
});

describe('cardOf', () => {
	it('finds a chat message by its id', () => {
		const host = makeHost('host1');
		messages.set('host1', host);
		expect(cardOf('host1')).toBe(host);
	});

	it('finds an Inline Use by its id once its host card is known, and nothing for an unknown id', () => {
		const host = makeHost('host1', { use1: useSource('use1') });
		messages.set('host1', host);
		syncInlineUses(host as never, { quiet: true });

		const use = cardOf('use1');
		expect(use).toMatchObject({ id: 'use1', type: 'feature' });
		expect(isInlineUse(use)).toBe(true);
		expect(hostOfInlineUse(use)).toBe(host);
		expect(cardOf('nothing')).toBeUndefined();
		expect(isInlineUse(host)).toBe(false);
	});
});

describe('after a reload', () => {
	it('finds an Inline Use that its host card stores, before the ready hook ran', () => {
		const host = makeHost('host1', { use1: useSource('use1') });
		messages.set('host1', host);
		globals.game.messages.contents = [host];

		expect(cardOf('use1')).toMatchObject({ id: 'use1' });
		expect(Hooks.callAll).not.toHaveBeenCalled();
	});
});

describe('everyCard', () => {
	it('lists the chat messages and the Inline Uses in the order they were made', () => {
		const host = Object.assign(makeHost('host1', { use1: useSource('use1', { timestamp: 20 }) }), {
			timestamp: 10,
		});
		const later = Object.assign(makeHost('later'), { timestamp: 30 });
		messages.set('host1', host);
		messages.set('later', later);
		globals.game.messages.contents = [host, later];
		syncInlineUses(host as never, { quiet: true });

		expect(everyCard().map((card) => (card as unknown as { id: string }).id)).toEqual([
			'host1',
			'use1',
			'later',
		]);
	});
});

describe('syncInlineUses', () => {
	it('runs the create hook for a new use, with its author, and the update hook with its change', () => {
		const host = makeHost('host1');
		messages.set('host1', host);
		syncInlineUses(host as never, { quiet: true });

		host.flags[SYSTEM_ID].inlineUses = { use1: useSource('use1') };
		syncInlineUses(host as never);
		const created = cardOf('use1');
		expect(Hooks.callAll).toHaveBeenCalledWith(
			'createChatMessage',
			created,
			expect.objectContaining({ nimbleInlineUse: true }),
			'player1',
		);

		host.flags[SYSTEM_ID].inlineUses = {
			use1: useSource('use1', { system: { actorName: 'Tessa', isMiss: true } }),
		};
		const change = { system: { isMiss: true } };
		syncInlineUses(host as never, {
			change: { flags: { [SYSTEM_ID]: { inlineUses: { use1: change } } } },
			userId: 'gm1',
		});

		expect(cardOf('use1')).toBe(created);
		expect((created as unknown as { system: { isMiss?: boolean } }).system.isMiss).toBe(true);
		expect(Hooks.callAll).toHaveBeenCalledWith(
			'updateChatMessage',
			created,
			change,
			expect.objectContaining({ nimbleInlineUse: true, diff: true }),
			'gm1',
		);
	});

	it('runs the delete hook when a use goes, or its host card goes', () => {
		const host = makeHost('host1', { use1: useSource('use1'), use2: useSource('use2') });
		messages.set('host1', host);
		syncInlineUses(host as never, { quiet: true });
		const first = cardOf('use1');
		const second = cardOf('use2');

		host.flags[SYSTEM_ID].inlineUses = { use2: useSource('use2') };
		syncInlineUses(host as never);
		expect(cardOf('use1')).toBeUndefined();
		expect(Hooks.callAll).toHaveBeenCalledWith(
			'deleteChatMessage',
			first,
			expect.any(Object),
			expect.anything(),
		);

		syncInlineUses(host as never, { deleted: true });
		expect(cardOf('use2')).toBeUndefined();
		expect(Hooks.callAll).toHaveBeenCalledWith(
			'deleteChatMessage',
			second,
			expect.any(Object),
			expect.anything(),
		);
	});
});

describe('writes of an Inline Use', () => {
	it('writes only its own path on the host card when the user can edit the host card', async () => {
		const host = makeHost('host1', { use1: useSource('use1') });
		messages.set('host1', host);
		syncInlineUses(host as never, { quiet: true });

		await (cardOf('use1') as unknown as { update(c: object): Promise<unknown> }).update({
			'system.isMiss': true,
		});

		expect(host.update).toHaveBeenCalledWith({
			flags: { [SYSTEM_ID]: { inlineUses: { use1: { system: { isMiss: true } } } } },
		});
		expect(query).not.toHaveBeenCalled();
	});

	it('asks the active GM when the user cannot edit the host card, and the GM writes it', async () => {
		const host = makeHost('host1', { use1: useSource('use1') }, false);
		messages.set('host1', host);
		syncInlineUses(host as never, { quiet: true });
		const deletion = new foundry.data.operators.ForcedDeletion();

		await writeInlineUse(host as never, 'use1', { 'flags.nimble.applied': deletion });

		expect(host.update).not.toHaveBeenCalled();
		const [name, data] = query.mock.calls[0] as [string, Record<string, unknown>];
		expect(data).toMatchObject({ hostId: 'host1', useId: 'use1' });

		registerInlineUses();
		const handler = queries[name] as (data: Record<string, unknown>) => Promise<unknown>;
		host.canUserModify = () => true;
		await handler(JSON.parse(JSON.stringify(data)));
		expect(host.update).toHaveBeenCalledWith({
			flags: { [SYSTEM_ID]: { inlineUses: { use1: expect.objectContaining({}) } } },
		});
	});

	it('runs the create checks of the document class on a new use, as on a new card', async () => {
		class CheckedMessage extends TestMessage {
			declare system: Record<string, unknown>;
			async _preCreate() {
				this.system = { ...this.system, incomingReactions: ['row'] };
			}
			toObject() {
				return { _id: this._id, system: this.system };
			}
		}
		globals.CONFIG.ChatMessage.documentClass = CheckedMessage;
		const host = makeHost('host1');
		messages.set('host1', host);

		await addInlineUse(host as never, { _id: 'use1', system: { actorName: 'Tessa' } });

		expect(host.flags[SYSTEM_ID].inlineUses.use1.system).toEqual({
			actorName: 'Tessa',
			incomingReactions: ['row'],
		});
	});

	it('runs the update checks of the document class on a change, as on a card', async () => {
		class CheckedMessage extends TestMessage {
			async _preUpdate(changed: Record<string, any>) {
				changed.flags = { [SYSTEM_ID]: { checked: true } };
			}
		}
		globals.CONFIG.ChatMessage.documentClass = CheckedMessage;
		const host = makeHost('host1', { use1: useSource('use1') });
		messages.set('host1', host);
		syncInlineUses(host as never, { quiet: true });

		await (cardOf('use1') as unknown as { update(c: object): Promise<unknown> }).update({
			'system.isMiss': true,
		});

		expect(host.update).toHaveBeenCalledWith({
			flags: {
				[SYSTEM_ID]: {
					inlineUses: {
						use1: { system: { isMiss: true }, flags: { [SYSTEM_ID]: { checked: true } } },
					},
				},
			},
		});
	});

	it('asks the active GM to delete a use when the user cannot edit the host card', async () => {
		const host = makeHost('host1', { use1: useSource('use1') }, false);
		messages.set('host1', host);
		syncInlineUses(host as never, { quiet: true });

		await (cardOf('use1') as unknown as { delete(): Promise<unknown> }).delete();

		expect(host.update).not.toHaveBeenCalled();
		expect(query.mock.calls[0][1]).toEqual({ hostId: 'host1', useId: 'use1', changes: null });
	});

	it('stores rolls as data', async () => {
		const host = makeHost('host1', { use1: useSource('use1') });
		messages.set('host1', host);
		syncInlineUses(host as never, { quiet: true });
		const roll = { toJSON: () => ({ class: 'Roll', formula: '1d4' }) };

		await (cardOf('use1') as unknown as { update(c: object): Promise<unknown> }).update({
			rolls: [roll, '{"class":"Roll"}'],
		});

		expect(host.update).toHaveBeenCalledWith({
			flags: {
				[SYSTEM_ID]: {
					inlineUses: { use1: { rolls: ['{"class":"Roll","formula":"1d4"}', '{"class":"Roll"}'] } },
				},
			},
		});
	});

	it('lands two quick writes one after the other', async () => {
		const host = makeHost('host1', { use1: useSource('use1') });
		messages.set('host1', host);
		syncInlineUses(host as never, { quiet: true });

		await Promise.all([
			writeInlineUse(host as never, 'use1', { 'flags.a': 1 }),
			writeInlineUse(host as never, 'use1', { 'flags.b': 2 }),
		]);

		expect(host.update).toHaveBeenCalledTimes(2);
		const stored = host.flags[SYSTEM_ID].inlineUses.use1;
		expect(stored['flags.a'] ?? stored.flags?.a).toBe(1);
		expect(stored['flags.b'] ?? stored.flags?.b).toBe(2);
	});
});
