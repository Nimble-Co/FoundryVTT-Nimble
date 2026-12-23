import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testDependencies } from '../../../managers/ItemActivationManager.js';
import { ResourceCostRule } from '../../../models/rules/resourceCost.js';
import { WouldDropToZeroRule } from '../../../models/rules/wouldDropToZero.js';
import * as giveWoundsModule from '../../../utils/actor/giveWounds.js';
import { NimbleFeatureItem } from '../../item/feature.js';
import { NimbleBaseActor } from '../base.svelte.js';

type Globals = Record<string, any>;
const globals = globalThis as Globals;

if (typeof Math.clamp !== 'function') {
	Math.clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
}

let give: ReturnType<typeof vi.fn>;

const pack = JSON.parse(
	readFileSync(
		resolve('packs/classFeatures/core/commander/commanders-order/i-can-do-this-all-day.json'),
		'utf8',
	),
);

const POOL = 'i-can-do-this-all-day-use';
const FIVE_MINUTES = 5 * 60 * 1000;

interface Player {
	id: string;
	active: boolean;
	isGM: boolean;
	query: ReturnType<typeof vi.fn>;
}

function user(id: string, extra: Partial<Player> = {}): Player {
	return { id, active: true, isGM: false, query: vi.fn(async () => false), ...extra };
}

const gm = user('gm', { isGM: true });

function online(self: Player, ...others: Player[]) {
	globals.game.user = self;
	globals.game.users = [self, ...others];
}

/** A Commander at `hp` of 20 HP with d10 Hit Dice, owned by the user `player`. */
function commander({ hp = 8, hitDice = 3, charges = 1 } = {}) {
	const actor = new NimbleBaseActor({
		_id: 'hero',
		name: 'Hero',
		type: 'character',
		system: {
			attributes: { hp: { value: hp, max: 20, temp: 0 }, wounds: { value: 0, max: 6 } },
		},
	} as never);
	Object.assign(actor.system.attributes, {
		hitDice: { 10: { current: hitDice } },
		bonusHitDice: [],
		hitDiceSizeBonus: 0,
	});
	const contents: unknown[] = [];
	Object.assign(actor, {
		uuid: 'Actor.hero',
		effects: [],
		statuses: new Set<string>(),
		token: null,
		classes: { commander: { system: { hitDieSize: 10, classLevel: 3 } } },
		items: { contents, get: (id: string) => contents.find((item) => (item as Item).id === id) },
		getRollData: () => ({ strength: 3 }),
		getDomain: () => new Set<string>(),
		getActiveTokens: () => [],
		testUserPermission: (who: { id: string }, level: number) =>
			level === 3 && (who.id === 'player' || who.id === 'gm'),
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				foundry.utils.setProperty(actor, path, value);
			}
		}),
	});
	const item = allDay(actor, contents, charges);
	actor.rules = [...item.rules.values()].filter(
		(rule) => (rule as { type?: string }).type === 'wouldDropToZero',
	) as never;
	return { actor, item };
}

type Hero = NimbleBaseActor;

function rule(data: Record<string, unknown>, item: object) {
	const Rule = data.type === 'resourceCost' ? ResourceCostRule : WouldDropToZeroRule;
	const made = new Rule({ type: data.type } as never, { strict: false });
	const { predicate: _predicate, ...fields } = data;
	Object.assign(made, fields);
	Object.defineProperty(made, 'parent', { get: () => item, configurable: true });
	Object.defineProperty(made, 'predicate', {
		get: () => ({ size: 0, test: () => true }),
		configurable: true,
	});
	return made;
}

/** I Can Do This ALL DAY! from the pack, with `charges` uses left. */
function allDay(actor: Hero, contents: unknown[], charges: number) {
	const item = Object.assign(Object.create(NimbleFeatureItem.prototype), {
		id: 'all-day',
		uuid: 'Actor.hero.Item.all-day',
		name: pack.name,
		img: 'icon.webp',
		permission: 3,
		tags: new Set<string>(),
		actor,
		isEmbedded: true,
		type: 'feature',
		flags: { nimble: { chargePools: { [POOL]: { identifier: POOL, current: charges, max: 1 } } } },
		system: structuredClone(pack.system),
		getDomain: () => new Set<string>(),
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				foundry.utils.setProperty(item, path, value);
			}
		}),
		_createActivationCard: vi.fn(async () => null),
		prepareChatCardData: vi.fn(async () => ({})),
	});
	const rules = (pack.system.rules as Array<Record<string, unknown>>).map((data) => {
		const kept = ['resourceCost', 'wouldDropToZero'].includes(String(data.type));
		return [data.id, kept ? rule(data, item) : { ...data, appliesTo: () => true }];
	});
	item.rules = new Map(rules as Array<[string, unknown]>);
	contents.push(item);
	return item;
}

const hpOf = (actor: Hero) => actor.system.attributes.hp.value;
const chargesLeft = (item: ReturnType<typeof commander>['item']) =>
	item.flags.nimble.chargePools[POOL].current;
const d10Left = (actor: Hero) =>
	(actor.system.attributes as unknown as { hitDice: Record<number, { current: number }> })
		.hitDice[10].current;

function costKey(item: ReturnType<typeof commander>['item'], size: number): string {
	const [id] = [...item.rules.entries()].find(([, each]) => each instanceof ResourceCostRule) ?? [];
	return `${id}:d${size}`;
}

/** The roll window of the use: what it was given, and the answer it gives. Null is a close. */
const window = {
	answer: null as Record<string, unknown> | null,
	waits: false,
	opened: [] as Array<Record<string, any>>,
};

function FakeActivationDialog(_actor: unknown, _item: unknown, _title: string, data: object) {
	window.opened.push(data as Record<string, any>);
	let settle: (value: unknown) => void = () => undefined;
	const promise = new Promise((done) => {
		settle = done;
	});
	if (!window.waits) settle(window.answer);
	return {
		render: async () => undefined,
		promise,
		close: async () => settle(null),
	};
}

/** How long each roll of the use takes. */
const slowRolls = { ms: 0 };

let saved: Record<string, unknown>;

beforeEach(() => {
	saved = {
		settings: globals.game.settings,
		combat: globals.game.combat,
		user: globals.game.user,
		users: globals.game.users,
		fromUuid: globals.fromUuid,
		ItemActivationConfigDialog: testDependencies.ItemActivationConfigDialog,
	};
	give = vi.spyOn(giveWoundsModule, 'giveWounds').mockResolvedValue(null) as never;
	window.answer = null;
	window.waits = false;
	slowRolls.ms = 0;
	window.opened = [];
	testDependencies.ItemActivationConfigDialog = FakeActivationDialog as never;
	globals.game.settings = { get: (_scope: string, key: string) => key !== 'debug' };
	globals.game.combat = null;
	(Hooks.call as ReturnType<typeof vi.fn>).mockReturnValue(true);
	globals.ChatMessage.getSpeaker = vi.fn(() => ({}));
	globals.CONST.CHAT_MESSAGE_STYLES = { OTHER: 0 };
	globals.CONFIG.sounds = { dice: 'dice' };
	// Each die lands on 4.
	vi.mocked(Roll).mockImplementation(((formula: string, data?: Record<string, unknown>) => {
		const dice = [...formula.matchAll(/(\d+)d(\d+)/g)];
		const total = dice.length
			? dice.reduce((sum, [, count]) => sum + Number(count) * 4, 0)
			: Number(formula);
		const roll = {
			formula,
			data,
			total,
			dice: [],
			evaluate: async () => {
				if (slowRolls.ms > 0) await new Promise((done) => setTimeout(done, slowRolls.ms));
				return roll;
			},
			evaluateSync: () => roll,
			toJSON: () => ({ formula, total }),
		};
		return roll;
	}) as never);
	online(gm);
});

afterEach(() => {
	globals.game.settings = saved.settings;
	globals.game.combat = saved.combat;
	globals.game.user = saved.user;
	globals.game.users = saved.users;
	globals.fromUuid = saved.fromUuid;
	testDependencies.ItemActivationConfigDialog = saved.ItemActivationConfigDialog as never;
	vi.mocked(Roll).mockReset();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

/** No player who owns the hero is online, so the window opens on this client. */
function askedHere(item: ReturnType<typeof commander>['item']) {
	globals.fromUuid = vi.fn(async (uuid: string) => (uuid === item.uuid ? item : null));
}

describe('I Can Do This ALL DAY! at a drop to 0 HP, asked on this client', () => {
	it('opens the roll window of the item with the damage and Let it happen', async () => {
		const { actor, item } = commander();
		askedHere(item);

		await actor.applyDamage(14);

		expect(window.opened).toHaveLength(1);
		expect(window.opened[0]).toMatchObject({
			lead: 'You take 14 damage and would drop to 0 HP.',
			note: 'You do not drop to 0 HP and get no Wound.',
			cancelLabel: 'Let it happen',
			namesSpend: true,
		});
	});

	it('a use stops the drop: no HP change from the damage, no Wound, the charge and the dice spent', async () => {
		const { actor, item } = commander({ hp: 8, hitDice: 3 });
		askedHere(item);
		window.answer = { rollMode: 0, resourceAmounts: { [costKey(item, 10)]: 2 } };

		await actor.applyDamage(14);

		expect(hpOf(actor)).toBe(8);
		expect(give).not.toHaveBeenCalled();
		expect(chargesLeft(item)).toBe(0);
		expect(d10Left(actor)).toBe(1);
		expect(item._createActivationCard).toHaveBeenCalledOnce();
	});

	it('Let it happen, or the close button, drops the hero with the Wound as before', async () => {
		const { actor, item } = commander();
		askedHere(item);
		window.answer = null;

		await actor.applyDamage(14);

		expect(hpOf(actor)).toBe(0);
		expect(give).toHaveBeenCalledWith(actor, 1, { cause: 'dropToZero', source: null });
		expect(chargesLeft(item)).toBe(1);
		expect(d10Left(actor)).toBe(3);
	});

	it('closes the window and drops the hero when no answer comes in 5 minutes', async () => {
		vi.useFakeTimers();
		const { actor, item } = commander();
		askedHere(item);
		window.waits = true;

		const damage = actor.applyDamage(14);
		await vi.advanceTimersByTimeAsync(FIVE_MINUTES);
		await damage;

		expect(hpOf(actor)).toBe(0);
		expect(give).toHaveBeenCalledWith(actor, 1, { cause: 'dropToZero', source: null });
		expect(chargesLeft(item)).toBe(1);
	});

	it('stops a use that has not spent yet when the 5 minutes end', async () => {
		vi.useFakeTimers();
		const { actor, item } = commander({ hp: 8, hitDice: 3 });
		askedHere(item);
		window.answer = { rollMode: 0, resourceAmounts: { [costKey(item, 10)]: 2 } };
		slowRolls.ms = 6 * 60 * 1000;

		const damage = actor.applyDamage(14);
		await vi.advanceTimersByTimeAsync(20 * 60 * 1000);
		await damage;

		expect(item._createActivationCard).not.toHaveBeenCalled();
		expect(chargesLeft(item)).toBe(1);
		expect(d10Left(actor)).toBe(3);
		expect(hpOf(actor)).toBe(0);
		expect(give).toHaveBeenCalledWith(actor, 1, { cause: 'dropToZero', source: null });
	});

	it('says only the drop when HP is set to 0 with no damage', async () => {
		const { actor, item } = commander();
		askedHere(item);

		await actor.setCurrentHP(0);

		expect(window.opened[0]).toMatchObject({ lead: 'You would drop to 0 HP.' });
	});

	it('opens no window when the charge is spent', async () => {
		const { actor, item } = commander({ charges: 0 });
		askedHere(item);

		await actor.applyDamage(14);

		expect(window.opened).toHaveLength(0);
		expect(hpOf(actor)).toBe(0);
		expect(give).toHaveBeenCalledWith(actor, 1, { cause: 'dropToZero', source: null });
	});

	it('opens no window when the hero has no Hit Dice', async () => {
		const { actor, item } = commander({ hitDice: 0 });
		askedHere(item);

		await actor.applyDamage(14);

		expect(window.opened).toHaveLength(0);
		expect(hpOf(actor)).toBe(0);
		expect(give).toHaveBeenCalledOnce();
	});
});

describe('I Can Do This ALL DAY! at a drop to 0 HP, asked on the player’s client', () => {
	it('asks the player who owns the hero, with the item and the damage', async () => {
		const player = user('player');
		online(gm, player);
		const { actor, item } = commander();

		await actor.applyDamage(14);

		expect(player.query).toHaveBeenCalledWith(
			expect.stringContaining('askOwner'),
			{
				question: expect.objectContaining({
					kind: 'useItem',
					itemUuid: item.uuid,
					damage: 14,
				}),
			},
			expect.objectContaining({ timeout: expect.any(Number) }),
		);
		expect(window.opened).toHaveLength(0);
	});

	it('a use on the player’s client stops the drop and the Wound', async () => {
		const player = user('player', { query: vi.fn(async () => true) });
		online(gm, player);
		const { actor } = commander();

		await actor.applyDamage(14);

		expect(hpOf(actor)).toBe(8);
		expect(give).not.toHaveBeenCalled();
	});

	it('no use, or no answer in time, drops the hero with the Wound', async () => {
		const player = user('player', {
			query: vi.fn(async () => {
				throw new Error('timed out');
			}),
		});
		online(gm, player);
		const { actor } = commander();

		await actor.applyDamage(14);

		expect(hpOf(actor)).toBe(0);
		expect(give).toHaveBeenCalledWith(actor, 1, { cause: 'dropToZero', source: null });
	});
});
