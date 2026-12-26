import type { Mock } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readItem } from '../../../../tests/fixtures/packContent.js';
import { testDependencies } from '../../../managers/ItemActivationManager.js';
import { ResourceCostRule } from '../../../models/rules/resourceCost.js';
import { WouldDropToZeroRule } from '../../../models/rules/wouldDropToZero.js';
import * as giveWoundsModule from '../../../utils/actor/giveWounds.js';
import { applyEffectFromCard } from '../../../utils/chat/applyEffectFromCard.js';
import { extractDamageEffectsFromItem } from '../../../view/dialogs/itemActivationConfigDialogHelpers.js';
import { NimbleChatMessage } from '../../chatMessage.js';
import { NimbleFeatureItem } from '../../item/feature.js';
import type { NimbleBaseActor } from '../base.svelte.js';
import { NimbleCharacter } from '../character.js';

type Globals = Record<string, any>;
const globals = globalThis as Globals;

if (typeof Math.clamp !== 'function') {
	Math.clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
}

let give: ReturnType<typeof vi.fn>;

const pack = readItem(
	'packs/classFeatures/core/commander/commanders-order/i-can-do-this-all-day.json',
);
const risingPhoenixPack = readItem(
	'packs/classFeatures/core/commander/commander-subclasses/spellblade/rising-phoenix.json',
);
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

/** A Commander at `hp` of `max` HP with d10 Hit Dice, owned by the user `player`. */
function commander({
	hp = 8,
	max = 20,
	hitDice = 3,
	charges = 1,
	name = 'Hero',
	source = pack,
} = {}) {
	const actor = new NimbleCharacter({ _id: 'hero', name, type: 'character' } as never);
	const contents: unknown[] = [];
	Object.assign(actor, {
		id: 'hero',
		name,
		type: 'character',
		isOwner: true,
		flags: {},
		system: {
			attributes: {
				hp: { value: hp, max, temp: 0 },
				wounds: { value: 0, max: 6 },
				hitDice: { 10: { current: hitDice } },
				bonusHitDice: [],
				hitDiceSizeBonus: 0,
			},
		},
		getFlag: () => undefined,
		uuid: 'Actor.hero',
		effects: [],
		statuses: new Set<string>(),
		token: null,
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
	Object.defineProperty(actor, 'classes', {
		value: { commander: { system: { hitDieSize: 10, classLevel: 3 } } },
	});
	const item = allDay(actor, contents, charges, source);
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

/** I Can Do This ALL DAY! (or another pack item) from the pack, with `charges` uses left. */
function allDay(actor: Hero, contents: unknown[], charges: number, source: typeof pack) {
	const POOL = (source.system.rules as Array<{ type: string; identifier: string }>).find(
		({ type }) => type === 'chargePool',
	)?.identifier as string;
	const item = Object.assign(Object.create(NimbleFeatureItem.prototype), {
		id: 'all-day',
		uuid: 'Actor.hero.Item.all-day',
		name: source.name,
		img: 'icon.webp',
		permission: 3,
		tags: new Set<string>(),
		actor,
		isEmbedded: true,
		type: 'feature',
		flags: { nimble: { chargePools: { [POOL]: { identifier: POOL, current: charges, max: 1 } } } },
		system: structuredClone(source.system),
		effects: new Map(
			(source.effects as Array<{ _id: string }>).map((effect) => [effect._id, effect]),
		),
		getDomain: () => new Set<string>(),
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				foundry.utils.setProperty(item, path, value);
			}
		}),
		_createActivationCard: vi.fn(async () => null),
		prepareChatCardData: vi.fn(async () => ({})),
	});
	const rules = (source.system.rules as Array<Record<string, unknown>>).map((data) => {
		const kept = ['resourceCost', 'wouldDropToZero'].includes(String(data.type));
		return [data.id, kept ? rule(data, item) : { ...data, appliesTo: () => true }];
	});
	item.rules = new Map(rules as Array<[string, unknown]>);
	contents.push(item);
	return item;
}

const hpOf = (actor: Hero) => actor.system.attributes.hp.value;
const chargesLeft = (item: ReturnType<typeof commander>['item']) =>
	Object.values(item.flags.nimble.chargePools as Record<string, { current: number }>)[0].current;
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
	/** Runs while the window is open, before its answer. */
	whileOpen: null as (() => void) | null,
};

/** The first damage formula, as the real window sends it with every answer. */
function windowRollFormula(item: Item): string {
	return extractDamageEffectsFromItem(item)[0]?.formula || '0';
}

function FakeActivationDialog(_actor: unknown, item: Item, _title: string, data: object) {
	window.opened.push(data as Record<string, any>);
	window.whileOpen?.();
	let settle: (value: unknown) => void = () => undefined;
	const promise = new Promise((done) => {
		settle = done;
	});
	if (!window.waits) {
		settle(window.answer && { ...window.answer, rollFormula: windowRollFormula(item) });
	}
	return {
		render: async () => undefined,
		promise,
		close: async () => settle(null),
	};
}

/** A damage roll: the Roll stub, with the options a DamageRoll keeps. */
function FakeDamageRoll(formula: string, data: Record<string, unknown>, options: object) {
	const roll = Object.assign(new Roll(formula, data), {
		options,
		isCritical: false,
		isMiss: false,
	});
	return Object.assign(roll, {
		toJSON: () => ({ class: 'DamageRoll', formula, total: roll.total, options, terms: [] }),
	});
}

/** The total of the d10 Hit Dice roll; null is 4 on each die, as every other roll is. */
const rolled = { hitDice: null as number | null };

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
		DamageRoll: testDependencies.DamageRoll,
		fromUuidSync: globals.fromUuidSync,
	};
	give = vi.spyOn(giveWoundsModule, 'giveWounds').mockResolvedValue(null) as never;
	window.answer = null;
	window.waits = false;
	slowRolls.ms = 0;
	rolled.hitDice = null;
	window.opened = [];
	window.whileOpen = null;
	confirm().mockReset().mockResolvedValue(true);
	testDependencies.ItemActivationConfigDialog = FakeActivationDialog as never;
	testDependencies.DamageRoll = FakeDamageRoll as never;
	globals.game.settings = { get: (_scope: string, key: string) => key !== 'debug' };
	globals.game.combat = null;
	(Hooks.call as ReturnType<typeof vi.fn>).mockReturnValue(true);
	globals.ChatMessage.getSpeaker = vi.fn(() => ({}));
	globals.CONST.CHAT_MESSAGE_STYLES = { OTHER: 0 };
	globals.CONFIG.sounds = { dice: 'dice' };
	// Each die lands on 4.
	vi.mocked(Roll).mockImplementation(((formula: string, data?: Record<string, any>) => {
		const dice = [...formula.matchAll(/(\d+)d(\d+)/g)];
		const total = dice.length
			? ((/d10\b/.test(formula) ? rolled.hitDice : null) ??
				dice.reduce((sum, [, count]) => sum + Number(count) * 4, 0))
			: Number(formula.replace('@cost.hitDiceRoll', String(data?.cost?.hitDiceRoll)));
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
	testDependencies.DamageRoll = saved.DamageRoll as never;
	globals.fromUuidSync = saved.fromUuidSync;
	vi.mocked(Roll).mockReset();
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const confirm = () => foundry.applications.api.DialogV2.confirm as unknown as Mock;

/** A started combat in which the hero has `actions` actions left. */
function inCombat(actions: number) {
	const combatant = {
		id: 'turn',
		actorId: 'hero',
		system: { actions: { base: { current: actions } } },
		getFlag: () => undefined,
		setFlag: vi.fn(async () => undefined),
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				foundry.utils.setProperty(combatant, path, value);
			}
		}),
	};
	globals.game.combat = {
		id: 'combat',
		started: true,
		round: 1,
		turn: 0,
		combatant: { id: 'other', actorId: 'ogre' },
		combatants: Object.assign([combatant], {
			get: (id: string) => (id === combatant.id ? combatant : undefined),
		}),
	};
	return combatant;
}

/** No player who owns the hero is online, so the window opens on this client. */
function askedHere(item: ReturnType<typeof commander>['item']) {
	globals.fromUuid = vi.fn(async (uuid: string) => (uuid === item.uuid ? item : null));
}

describe('I Can Do This ALL DAY! at a drop to 0 HP, asked on this client', () => {
	it('opens the roll window of the item with the damage and Let it happen', async () => {
		const player = user('player');
		online(player, gm);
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

	it('names the hero when the GM gets the window, once escaped', async () => {
		const { actor, item } = commander({ name: 'Tom & Jo' });
		askedHere(item);

		await actor.applyDamage(14);

		expect(window.opened[0]).toMatchObject({
			lead: 'Tom & Jo takes 14 damage and would drop to 0 HP.',
			note: 'Tom & Jo does not drop to 0 HP and gets no Wound.',
		});
	});

	it('a use in a started combat spends its action, and the window says so', async () => {
		const combatant = inCombat(3);
		const { actor, item } = commander();
		askedHere(item);
		item._createActivationCard.mockImplementation(async (card: unknown) => card);
		window.answer = { rollMode: 0, resourceAmounts: { [costKey(item, 10)]: 1 } };

		await actor.applyDamage(14);

		expect(window.opened[0]).toMatchObject({ spendsActions: 1 });
		expect(combatant.system.actions.base.current).toBe(2);
		expect(give).not.toHaveBeenCalled();
	});

	it('with no action left, asks the drop in the window first, then tells the missing action', async () => {
		const combatant = inCombat(0);
		const { actor, item } = commander();
		askedHere(item);
		window.answer = { rollMode: 0, resourceAmounts: { [costKey(item, 10)]: 1 } };
		const asked: string[] = [];
		window.whileOpen = () => asked.push('window');
		confirm().mockImplementation(async () => {
			asked.push('actions');
			return true;
		});

		await actor.applyDamage(14);

		expect(asked).toEqual(['window', 'actions']);
		expect(window.opened[0]).toMatchObject({ lead: expect.stringContaining('would drop') });
		expect(combatant.system.actions.base.current).toBe(0);
		expect(hpOf(actor)).toBe(8);
		expect(give).not.toHaveBeenCalled();
	});

	it('spends no action out of combat', async () => {
		const { actor, item } = commander();
		askedHere(item);
		window.answer = { rollMode: 0, resourceAmounts: { [costKey(item, 10)]: 1 } };

		await actor.applyDamage(14);

		expect(window.opened[0].spendsActions ?? 0).toBe(0);
		expect(confirm()).not.toHaveBeenCalled();
	});

	it('Let it happen takes the damage from the HP of the answer: a heal while the window is open can keep the hero up', async () => {
		const { actor, item } = commander({ hp: 10 });
		askedHere(item);
		window.whileOpen = () => {
			actor.system.attributes.hp.value = 30;
		};

		await actor.applyDamage(14);

		expect(hpOf(actor)).toBe(16);
		expect(give).not.toHaveBeenCalled();
	});

	it('Let it happen still drops the hero when the HP of the answer is too low', async () => {
		const { actor, item } = commander({ hp: 10 });
		askedHere(item);
		window.whileOpen = () => {
			actor.system.attributes.hp.value = 12;
			actor.system.attributes.hp.temp = 1;
		};

		await actor.applyDamage(14);

		expect(hpOf(actor)).toBe(0);
		expect(actor.system.attributes.hp.temp).toBe(0);
		expect(give).toHaveBeenCalledWith(actor, 1, { cause: 'dropToZero', source: null });
	});

	it('an error after the use does not drop the hero', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const { actor, item } = commander({ hp: 8 });
		askedHere(item);
		window.answer = { rollMode: 0, resourceAmounts: { [costKey(item, 10)]: 1 } };
		item._afterUse = vi.fn(async () => {
			throw new Error('after the use');
		});

		await actor.applyDamage(14);

		expect(chargesLeft(item)).toBe(0);
		expect(hpOf(actor)).toBe(8);
		expect(give).not.toHaveBeenCalled();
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
		online(user('player'), gm);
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

/** An enemy that the card's damage reaches through its token. */
function enemy(name: string) {
	const actor = {
		name,
		applyDamage: vi.fn(async (amount: number) => {
			actor.system.attributes.hp.value -= amount;
		}),
		system: {
			attributes: {
				armor: 'none',
				hp: { value: 30, temp: 0, max: 30 },
				damageResistances: [],
				damageImmunities: [],
				damageVulnerabilities: [],
			},
			damageReductions: [],
		},
		uuid: `Actor.${name}`,
		isOwner: true,
		effects: [],
		deleteEmbeddedDocuments: vi.fn(),
		update: vi.fn(),
	};
	return actor;
}

/** The card of the use, as posted with these targets. */
function cardOf(item: ReturnType<typeof commander>['item'], targets: string[]) {
	const data = item._createActivationCard.mock.calls[0]?.[0] as {
		flags: Record<string, unknown>;
		system: { activation: { effects: Array<Record<string, any>> } };
	};
	const card = new NimbleChatMessage({
		type: 'feature',
		flags: data.flags,
		speaker: { actor: 'hero' },
		system: { targets, isCritical: false, isMiss: false, activation: data.system.activation },
	} as unknown as ChatMessage.CreateData);
	Object.assign(card, { update: vi.fn(async () => card) });
	return { card, steps: data.system.activation.effects };
}

describe('Rising Phoenix at a drop to 0 HP', () => {
	it('a use stops the drop and the Wound, and its card deals the full sum as fire damage to each target', async () => {
		const player = user('player');
		online(player, gm);
		const { actor, item } = commander({ hp: 8, hitDice: 3, source: risingPhoenixPack });
		askedHere(item);
		window.answer = { rollMode: 0, resourceAmounts: { [costKey(item, 10)]: 3 } };

		await actor.applyDamage(14);

		expect(window.opened[0]).toMatchObject({ lead: 'You take 14 damage and would drop to 0 HP.' });
		expect(hpOf(actor)).toBe(8);
		expect(give).not.toHaveBeenCalled();
		expect(d10Left(actor)).toBe(0);

		const goblin = enemy('Goblin');
		const ogre = enemy('Ogre');
		const tokens: Record<string, unknown> = {
			'Scene.s.Token.goblin': { actor: goblin },
			'Scene.s.Token.ogre': { actor: ogre },
		};
		globals.fromUuidSync = vi.fn((uuid: string) => tokens[uuid] ?? null);
		const { card, steps } = cardOf(item, Object.keys(tokens));
		online(gm, player);
		await card.applyAllDamage();

		expect(goblin.applyDamage).toHaveBeenCalledWith(12);
		expect(ogre.applyDamage).toHaveBeenCalledWith(12);
		expect(steps.find((step) => step.type === 'applyEffect')).toMatchObject({
			recipient: 'targets',
		});
	});

	/** Rising Phoenix with these steps after its fire step. */
	function risingPhoenixWith(...after: Array<{ type: string }>) {
		const source = structuredClone(risingPhoenixPack);
		const steps = source.system.activation.effects as Array<{ type: string }>;
		steps.splice(steps.findIndex(({ type }) => type === 'damage') + 1, 0, ...after);
		return source;
	}

	/** Two goblins that the GM's click on the card reaches. */
	function twoGoblins(hero: Hero, item: ReturnType<typeof commander>['item']) {
		const goblins = { 'Scene.s.Token.a': enemy('GoblinA'), 'Scene.s.Token.b': enemy('GoblinB') };
		const lookup: Record<string, unknown> = {
			...Object.fromEntries(Object.entries(goblins).map(([uuid, actor]) => [uuid, { actor }])),
			'Actor.hero': hero,
			[item.uuid as string]: {
				uuid: item.uuid,
				actor: hero,
				effects: {
					get: (id: string) => {
						const effect = (risingPhoenixPack.effects as Array<{ _id: string; name: string }>).find(
							({ _id }) => _id === id,
						);
						return effect && { name: effect.name, toObject: () => structuredClone(effect) };
					},
				},
			},
		};
		globals.fromUuidSync = vi.fn((uuid: string) => lookup[uuid] ?? null);
		vi.spyOn(
			NimbleChatMessage as unknown as { getSpeakerActor(): unknown },
			'getSpeakerActor',
		).mockReturnValue(hero);
		return Object.values(goblins);
	}

	/** Uses Rising Phoenix at a drop, as the real window answers: 2 Hit Dice that roll `sum`. */
	async function useAtDrop(sum: number, options: Parameters<typeof commander>[0] = {}) {
		const { actor, item } = commander({ hp: 8, source: risingPhoenixPack, ...options });
		askedHere(item);
		rolled.hitDice = sum;
		window.answer = { rollMode: 0, resourceAmounts: { [costKey(item, 10)]: 2 } };
		await actor.applyDamage(14);
		const goblins = twoGoblins(actor, item);
		const { card, steps } = cardOf(item, ['Scene.s.Token.a', 'Scene.s.Token.b']);
		return { actor, card, steps, goblins };
	}

	it('a roll of 11 deals 11 Fire to each target from the card, and Smoldering applies', async () => {
		const create = vi.fn(async (data: { statuses: string[] }) => ({ ...data, uuid: 'new' }));
		const fromStatusEffect = async (status: string) => {
			const source: Record<string, unknown> = { statuses: [status] };
			return {
				statuses: new Set([status]),
				updateSource: (patch: object) => Object.assign(source, patch),
				toObject: () => source,
			};
		};
		vi.stubGlobal('ActiveEffect', { implementation: { create, fromStatusEffect } });
		const { card, steps, goblins } = await useAtDrop(11);
		await card.applyAllDamage();
		await applyEffectFromCard(
			card as never,
			steps.find((step) => step.type === 'applyEffect') as never,
		);

		expect(steps.find((step) => step.type === 'damage')?.roll).toMatchObject({ total: 11 });
		for (const goblin of goblins) expect(goblin.applyDamage).toHaveBeenCalledWith(11);
		expect(create.mock.calls.map(([data]) => data.statuses)).toEqual([
			['smoldering'],
			['smoldering'],
		]);
	});

	it('with max HP 11 and a roll of 22, the HP stops at 11 and each target takes 22', async () => {
		const { actor, card, goblins } = await useAtDrop(22, { max: 11 });
		await card.applySelfHealing();
		await card.applyAllDamage();

		expect(hpOf(actor)).toBe(11);
		for (const goblin of goblins) expect(goblin.applyDamage).toHaveBeenCalledWith(22);
	});

	it('a second damage step after the fire step keeps its own formula', async () => {
		const cold = {
			id: 'cold',
			type: 'damage',
			damageType: 'cold',
			formula: '1d8',
			parentContext: null,
			parentNode: null,
		};
		const { steps } = await useAtDrop(13, { source: risingPhoenixWith(cold) });

		const [fire, second] = steps.filter((step) => step.type === 'damage');
		expect(fire.roll).toMatchObject({ total: 13 });
		expect(second.roll).toMatchObject({ formula: '1d8' });
	});
});
