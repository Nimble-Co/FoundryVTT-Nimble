import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import type { EffectNode } from '#types/effectTree.js';
import { openActivationEvents } from '../activationEvents.js';
import {
	freeUseEvent,
	freeUseEventHost,
	freeUseSink,
	inlineUsePlace,
	useCardHasSomethingToClick,
	useResults,
} from '../freeUseFold.js';
import { forgetInlineUses, syncInlineUses } from '../inlineUses.js';

type Globals = Record<string, any>;
const globals = globalThis as Globals;

const node = (fields: Record<string, unknown>) =>
	({ id: String(fields.type), parentNode: null, parentContext: null, ...fields }) as EffectNode;

const reason = {
	key: 'NIMBLE.rules.useItemFree.cardLine',
	data: { trigger: { key: 'NIMBLE.rules.useItemFree.reasons.onCritReceived' }, feature: 'Fury' },
};

describe('useCardHasSomethingToClick', () => {
	it('is true for a Use an Item button, or a step before the card with text, and false for one with none', () => {
		const useItem = (fields: Record<string, unknown>) => ({
			activation: { effects: [node({ type: 'useItem', items: [], freeOf: [], ...fields })] },
		});

		expect(useCardHasSomethingToClick(useItem({ when: 'button', text: '' }))).toBe(true);
		expect(useCardHasSomethingToClick(useItem({ when: 'beforeCard', text: 'Straight' }))).toBe(
			true,
		);
		expect(useCardHasSomethingToClick(useItem({ when: 'beforeCard', text: ' ' }))).toBe(false);
	});

	it('is false for self effects, pool steps and empty notes', () => {
		const effects = [
			node({ type: 'applyEffect', recipient: 'self' }),
			node({ type: 'pool', poolType: 'dice', action: 'rollDie' }),
			node({ type: 'note', text: '  ' }),
			node({ type: 'wound', amount: 1, recipient: 'self' }),
			node({ type: 'endConditions', recipient: 'self', which: 'negative', conditions: [] }),
		];
		expect(useCardHasSomethingToClick({ targets: [], activation: { effects } })).toBe(false);
	});

	it('is true with a note to read, so its text keeps the card', () => {
		const effects = [node({ type: 'note', noteType: 'reminder', text: 'Move up to 3 spaces.' })];
		expect(useCardHasSomethingToClick({ targets: [], activation: { effects } })).toBe(true);
	});

	it.each([
		['damage', { type: 'damage', formula: '1' }],
		['save', { type: 'savingThrow' }],
		['healing', { type: 'healing' }],
		['move', { type: 'move' }],
		['effect for targets', { type: 'applyEffect', recipient: 'targets' }],
		['Wound for targets', { type: 'wound', amount: 1, recipient: 'targets' }],
		['End Conditions for targets', { type: 'endConditions', recipient: 'targets' }],
		[
			'self effect that waits for a click',
			{ type: 'applyEffect', recipient: 'self', waitsForClick: true },
		],
	])('is true with a %s step', (_name, fields) => {
		expect(useCardHasSomethingToClick({ activation: { effects: [node(fields)] } })).toBe(true);
	});

	it('is true with a target or an area to place', () => {
		expect(useCardHasSomethingToClick({ targets: ['Token.t'] })).toBe(true);
		expect(
			useCardHasSomethingToClick({
				activation: { acquireTargetsFromTemplate: true, template: { shape: 'circle' } },
			}),
		).toBe(true);
	});
});

describe('freeUseEvent', () => {
	it('is one line: who used what for free, why, and the pools it changed', () => {
		const pool = node({
			type: 'pool',
			poolType: 'dice',
			poolIdentifier: 'fury',
			result: { applied: true, poolLabel: 'Fury Dice', faces: [3, 4] },
		});
		const event = freeUseEvent({
			actorName: 'Hero',
			item: { name: 'Rage', img: 'rage.webp' },
			reason,
			effects: [pool],
		});
		expect(event).toMatchObject({
			kind: 'freeUse',
			img: 'rage.webp',
			text: {
				key: 'NIMBLE.chat.events.freeUse.text',
				data: { name: 'Hero', item: { link: { name: 'Rage' } } },
			},
			cause: {
				key: 'NIMBLE.chat.events.freeUse.causeWithResults',
				data: {
					cause: {
						key: 'NIMBLE.chat.events.freeUse.cause',
						data: { trigger: reason.data.trigger, feature: 'Fury' },
					},
					results: {
						key: 'NIMBLE.chat.events.freeUse.poolNow',
						data: { pool: 'Fury Dice', value: '3, 4' },
					},
				},
			},
		});
	});

	it('has only the reason when no pool changed', () => {
		const event = freeUseEvent({ actorName: 'Hero', item: { name: 'Rage' }, reason, effects: [] });
		expect(event.cause?.key).toBe('NIMBLE.chat.events.freeUse.cause');
		expect(event.icon).toBe('fa-solid fa-forward');
		expect(useResults([])).toBeNull();
	});
});

describe('freeUseSink', () => {
	let previous: Record<string, unknown>;
	let card: { id: string; type: string; whisper: string[]; update: ReturnType<typeof vi.fn> };

	beforeEach(() => {
		previous = {
			messages: globals.game.messages,
			users: globals.game.users,
			user: globals.game.user,
		};
		card = { id: 'host', type: 'feature', whisper: [], update: vi.fn(async () => undefined) };
		globals.game.messages = { get: (id: string) => (id === 'host' ? card : undefined) };
		globals.game.user = { id: 'gm', isGM: true, isActiveGM: true };
	});

	afterEach(() => {
		Object.assign(globals.game, previous);
	});

	it('is null when the host card is gone', () => {
		expect(freeUseSink({ cardId: 'missing' }, { gmOnly: false })).toBeNull();
	});

	it('is null when the host card cannot show a GM line', () => {
		expect(freeUseSink({ cardId: 'host' }, { gmOnly: true })).toBeNull();
	});

	it('is null for a use that everyone sees when the host card is whispered', () => {
		card.whisper = ['gm'];
		expect(freeUseSink({ cardId: 'host' }, { gmOnly: false })).toBeNull();
	});

	it('writes the lines on the host card', async () => {
		const line = freeUseEvent({ actorName: 'Hero', item: { name: 'Rage' }, reason, effects: [] });
		const sink = freeUseSink({ cardId: 'host' }, { gmOnly: false });

		expect(await sink?.([line])).toBe(true);

		expect(card.update).toHaveBeenCalledWith({ [`flags.${SYSTEM_ID}.events`]: [line] });
	});
});

describe('a free use that is a step of another use', () => {
	const actor = { uuid: 'Actor.hero' };
	const line = () =>
		freeUseEvent({ actorName: 'Hero', item: { name: 'Beast' }, reason, effects: [], paid: true });

	it("puts its line with the lines of the open use, for that use's card", async () => {
		const parent = openActivationEvents(actor);

		const sink = freeUseSink({ parentUse: true }, { gmOnly: false, actor });
		const event = line();

		expect(await sink?.([event])).toBe(true);
		expect(parent?.take()).toEqual([event]);
		expect(freeUseEventHost({ parentUse: true }, { gmOnly: false })).toEqual({});
	});

	it('says what it was, with no "for free", when it spent a cost', () => {
		expect(line().text).toEqual({
			key: 'NIMBLE.chat.events.freeUse.textPaid',
			data: expect.objectContaining({ name: 'Hero' }),
		});
	});

	it('is null with no open use, or for a use that only the GMs see', () => {
		expect(
			freeUseSink({ parentUse: true }, { gmOnly: false, actor: { uuid: 'Actor.none' } }),
		).toBeNull();
		openActivationEvents(actor);
		expect(freeUseSink({ parentUse: true }, { gmOnly: true, actor })).toBeNull();
	});
});

describe('inlineUsePlace', () => {
	interface HostCard {
		id: string;
		type: string;
		whisper: string[];
		author: { id: string; isGM: boolean };
		flags: Record<string, any>;
		canUserModify: () => boolean;
		update: ReturnType<typeof vi.fn>;
	}
	let previous: Record<string, unknown>;
	let cards: Map<string, HostCard>;

	const hostCard = (id: string, fields: Partial<HostCard> = {}): HostCard => {
		const card: HostCard = {
			id,
			type: 'base',
			whisper: [],
			author: { id: 'player1', isGM: false },
			flags: {},
			canUserModify: () => true,
			update: vi.fn(async () => undefined),
			...fields,
		};
		cards.set(id, card);
		return card;
	};
	const source = (id = 'use1') => ({ _id: id, type: 'base', author: 'player1', system: {} });
	const publicUse = { gmOnly: false, readers: { whisper: [], author: 'player1' } };
	const storedUse = (card: HostCard) =>
		card.update.mock.calls.map(([change]) => change?.flags?.[SYSTEM_ID]?.inlineUses).find(Boolean);
	const storedLines = (card: HostCard) =>
		card.update.mock.calls.map(([change]) => change[`flags.${SYSTEM_ID}.events`]).find(Boolean);

	let savedClass: unknown;

	beforeEach(() => {
		forgetInlineUses();
		savedClass = globals.CONFIG.ChatMessage.documentClass;
		globals.CONFIG.ChatMessage.documentClass = class {
			_id = '';
			constructor(data: object) {
				Object.assign(this, data);
			}
			get id() {
				return this._id;
			}
		};
		cards = new Map();
		previous = {
			messages: globals.game.messages,
			users: globals.game.users,
			user: globals.game.user,
		};
		const gm = { id: 'gm', isGM: true };
		const users = [gm, { id: 'player1', isGM: false }];
		globals.game.messages = {
			get: (id: string) => cards.get(id),
			get contents() {
				return [...cards.values()];
			},
		};
		globals.game.users = Object.assign(users, {
			get: (id: string) => users.find((user) => user.id === id),
			activeGM: null,
		});
		globals.game.user = { id: 'gm', isGM: true, isActiveGM: true };
	});

	afterEach(() => {
		Object.assign(globals.game, previous);
		globals.CONFIG.ChatMessage.documentClass = savedClass;
	});

	it('stores the use on the host card, then its lines', async () => {
		const card = hostCard('host');
		const line = freeUseEvent({ actorName: 'Hero', item: { name: 'Rage' }, reason });

		const place = inlineUsePlace({ cardId: 'host' }, publicUse);
		expect(await place?.store(source(), [line])).toBe(true);

		expect(storedUse(card)).toEqual({ use1: source() });
		expect(storedLines(card)).toEqual([line]);
		expect(place?.eventHost).toEqual({ id: 'host' });
	});

	it('takes the use away again when its line cannot go on the host card', async () => {
		const card = hostCard('host');
		globals.game.user = { id: 'player1', isGM: false, isActiveGM: false };
		const line = freeUseEvent({ actorName: 'Hero', item: { name: 'Rage' }, reason });

		const place = inlineUsePlace({ cardId: 'host' }, publicUse);
		expect(await place?.store(source(), [line])).toBe(false);

		const removal = card.update.mock.calls.at(-1)?.[0] as Record<string, unknown>;
		expect(Object.keys(removal)).toEqual([`flags.${SYSTEM_ID}.inlineUses.use1`]);
	});

	it('is null when the host card is gone, or is read by other users than the use', () => {
		hostCard('whispered', { whisper: ['gm'] });
		hostCard('public');

		expect(inlineUsePlace({ cardId: 'missing' }, publicUse)).toBeNull();
		expect(inlineUsePlace({ cardId: 'whispered' }, publicUse)).toBeNull();
		expect(
			inlineUsePlace({ cardId: 'public' }, { gmOnly: true, readers: { whisper: ['gm'] } }),
		).toBeNull();
		expect(
			inlineUsePlace(
				{ cardId: 'whispered' },
				{ gmOnly: false, readers: { whisper: ['player1'], author: 'player1' } },
			),
		).toBeNull();
	});

	it('puts a use for the GMs only on a card that only GMs read', () => {
		hostCard('gmCard', { whisper: ['gm'], author: { id: 'gm', isGM: true } });

		const place = inlineUsePlace(
			{ cardId: 'gmCard' },
			{ gmOnly: true, readers: { whisper: ['gm'], author: 'player1' } },
		);

		expect(place).not.toBeNull();
	});

	it('puts a whispered use on a card whispered to the same users', () => {
		hostCard('self', { whisper: ['player1'] });

		const place = inlineUsePlace(
			{ cardId: 'self' },
			{ gmOnly: false, readers: { whisper: ['player1'], author: 'player1' } },
		);

		expect(place).not.toBeNull();
	});

	it('puts a use that an Inline Use started on the host card of that Inline Use', async () => {
		const card = hostCard('host', {
			flags: { [SYSTEM_ID]: { inlineUses: { first: source('first') } } },
		});
		const previousConfig = globals.CONFIG.ChatMessage;
		globals.CONFIG.ChatMessage = {
			...previousConfig,
			documentClass: class {
				_id = '';
				constructor(data: object) {
					Object.assign(this, data);
				}
				get id() {
					return this._id;
				}
			},
		};
		try {
			syncInlineUses(card as never, { quiet: true });

			const place = inlineUsePlace({ cardId: 'first' }, publicUse);
			await place?.store(source('second'), []);

			expect(place?.eventHost).toEqual({ id: 'host' });
			expect(storedUse(card)).toEqual({ second: source('second') });
		} finally {
			globals.CONFIG.ChatMessage = previousConfig;
		}
	});

	it('with no host card, puts the line on the card of the moment and stores the use there', async () => {
		const moment = { key: 'turnStart:Actor.hero', heading: { key: 'heading' } };
		const created: Record<string, any>[] = [];
		const create = vi.fn(async (data: Record<string, any>) => {
			created.push(data);
			hostCard('moment', { type: 'effectsEnded', flags: data.flags, system: data.system } as never);
		});
		const previousCreate = globals.ChatMessage.create;
		globals.ChatMessage.create = create;
		try {
			const line = freeUseEvent({ actorName: 'Hero', item: { name: 'Rage' }, reason });

			const place = inlineUsePlace({ moment }, publicUse);
			expect(await place?.store(source(), [line])).toBe(true);

			expect(created[0].flags[SYSTEM_ID].events).toEqual([line]);
			expect(storedUse(cards.get('moment') as HostCard)).toEqual({ use1: source() });
			expect(place?.eventHost).toEqual({ moment, whisper: [] });
		} finally {
			globals.ChatMessage.create = previousCreate;
		}
	});

	it('is null for a step of another use', () => {
		expect(inlineUsePlace({ parentUse: true }, publicUse)).toBeNull();
	});
});
