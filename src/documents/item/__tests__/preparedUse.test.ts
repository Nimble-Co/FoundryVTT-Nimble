import type { Mock } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ResourceCost } from '#types/resourceCost.d.ts';
import {
	NOTHING_KEPT,
	setEffects,
	wolfForm,
} from '../../../../tests/fixtures/actorTransformation.js';
import { heldRollEffect } from '../../../../tests/fixtures/heldRollEffect.js';
import { unidentifiedRing } from '../../../../tests/fixtures/unidentifiedObject.ts';
import { testDependencies } from '../../../managers/ItemActivationManager.js';
import { MoreFeaturesToChooseRule } from '../../../models/rules/moreFeaturesToChoose.js';
import { ResourceCostRule } from '../../../models/rules/resourceCost.js';
import { UNUSABLE_REASON } from '../../../utils/actorTransformation/unusableReason.js';
import { useItemStepDependencies } from '../../../utils/useItemStep/pickStepItem.js';
import { NimbleCharacter } from '../../actor/character.js';
import { NimbleFeatureItem } from '../feature.js';
import { NimbleMonsterFeatureItem } from '../monsterFeature.js';
import { NimbleObjectItem } from '../object.js';
import { NimbleSpellItem } from '../spell.js';

type Globals = Record<string, any>;
const globals = globalThis as Globals;

const FURY = 'actor:fury';

/** The hero has a Fury Dice pool, and a held change that its next attack uses. */
function heroData({ mana = 5 } = {}) {
	const pool = {
		id: 'rage',
		name: 'Rage',
		type: 'feature',
		flags: {},
		system: {},
		rules: new Map([
			[
				'pool',
				{
					type: 'dicePool',
					disabled: false,
					id: 'pool',
					identifier: 'fury',
					label: 'Fury Dice',
					scope: 'actor',
					dieSize: 'd6',
					max: '3',
					initial: 'zero',
				},
			],
		]),
	};
	const items = [pool] as unknown[];
	return {
		id: 'hero',
		uuid: 'Actor.hero',
		name: 'Hero',
		type: 'character',
		token: null,
		isOwner: true,
		flags: {
			nimble: {
				dicePools: {
					[FURY]: { identifier: 'fury', label: 'Fury Dice', dieSize: 'd6', max: 3, faces: [4, 5] },
				},
			},
		},
		rules: [] as unknown[],
		statuses: new Set<string>(),
		effects: [
			heldRollEffect('held', { kind: 'advantage', label: 'Advantage', whichRoll: 'holderAttacks' }),
		],
		items: Object.assign(items, { contents: items, get: () => undefined as unknown }),
		system: {
			resources: { mana: { current: mana, max: 10 }, highestUnlockedSpellTier: 3 },
			attributes: { hp: { value: 20, max: 20, temp: 0 }, wounds: { value: 0, max: 6 } },
			damageBonuses: [] as unknown[],
		},
		getFlag: () => undefined as unknown,
		getDomain: () => new Set<string>(),
		getActiveTokens: () => [],
		createEmbeddedDocuments: vi.fn(async () => []),
		deleteEmbeddedDocuments: vi.fn(async () => []),
		applyDamage: vi.fn(async () => undefined),
	};
}

/** Adds what reads and writes the creature itself, and makes it the creature of its uuid. */
function live<T extends ReturnType<typeof heroData>>(actor: T) {
	globals.fromUuidSync = (uuid: string) => (uuid === actor.uuid ? actor : null);
	return Object.assign(actor, {
		getRollData: () => ({ mana: actor.system.resources.mana.current }),
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				foundry.utils.setProperty(actor, path, value);
			}
		}),
	});
}

function hero(options: { mana?: number } = {}) {
	return live(heroData(options));
}

type Hero = ReturnType<typeof hero>;

function manaOf(actor: Hero): number {
	return actor.system.resources.mana.current;
}

function itemOf(prototype: object, actor: Hero, data: Record<string, unknown>) {
	return Object.assign(Object.create(prototype), {
		id: data.name,
		uuid: `Item.${data.name}`,
		img: 'icon.webp',
		permission: 3,
		tags: new Set<string>(),
		actor,
		rules: new Map(),
		getDomain: () => new Set<string>(),
		_createActivationCard: vi.fn(async (card: unknown) => card),
		// The foundry mock merges shallowly, so the kind's card data would replace the base system.
		prepareChatCardData: vi.fn(async () => ({})),
		...data,
	});
}

const DAMAGE = { id: 'dmg', type: 'damage', damageType: 'fire', formula: '1d8', canMiss: true };

/** A tier 2 attack spell. */
function spell(actor: Hero, activation: Record<string, unknown> = {}) {
	return itemOf(NimbleSpellItem.prototype, actor, {
		name: 'Fire Bolt',
		type: 'spell',
		system: {
			identifier: 'fire-bolt',
			tier: 2,
			school: 'fire',
			activation: { effects: [{ ...DAMAGE }], targets: { count: 1 }, ...activation },
			description: { baseEffect: '', higherLevelEffect: '', upcastEffect: '' },
			properties: { selected: [] },
			scaling: null,
		},
	});
}

/** An attack of a feature. */
function feature(actor: Hero) {
	return itemOf(NimbleFeatureItem.prototype, actor, {
		name: 'Wild Strike',
		type: 'feature',
		system: {
			identifier: 'wild-strike',
			activation: {
				effects: [{ ...DAMAGE }],
				targets: { count: 1, attackType: 'reach', distance: 1 },
			},
			properties: { selected: [] },
		},
	});
}

/** An attack of a monster ability with no attack type, as a Form gives it to a hero: it costs 1 action. */
function talons(actor: Hero) {
	return itemOf(NimbleMonsterFeatureItem.prototype, actor, {
		name: 'Talons',
		type: 'monsterFeature',
		system: {
			subtype: 'action',
			activation: {
				cost: { type: 'action', quantity: 1, details: '', isReaction: false },
				effects: [{ ...DAMAGE, formula: '1d4+@level' }],
				targets: { count: 1 },
			},
			properties: { selected: [] },
		},
	});
}

/** A real feature, so its private macro steps run. */
function macroFeature(actor: Hero, macro = '') {
	const item = new NimbleFeatureItem({
		name: 'Wild Strike',
		type: 'feature',
		system: { macro, activation: {} },
	} as never);
	const makeCard = vi.fn();
	Object.assign(item, { actor, _createActivationCard: makeCard });
	return { item, makeCard };
}

/** The item has this cost, and can go beyond what the creature has. */
function giveCost(
	item: { rules: Map<string, unknown> },
	kind: ResourceCost['kind'],
	amount: number,
) {
	const beyond: ResourceCost['beyond'] = 'halfMaxHpDamage';
	const rule = new ResourceCostRule({ type: 'resourceCost' } as never, { strict: false });
	Object.assign(rule, {
		id: kind,
		type: 'resourceCost',
		disabled: false,
		kind,
		amount: String(amount),
		spendMode: 'fixed',
		min: '',
		max: '',
		beyond,
	});
	Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
	Object.defineProperty(rule, 'predicate', {
		get: () => ({ size: 0, test: () => true }),
		configurable: true,
	});
	item.rules.set(kind, rule);
}

/** The item spends 1 charge of its own pool. Gives the pool. */
function giveCharge(actor: Hero, item: Record<string, any>) {
	const pool = { identifier: 'focus', label: 'Focus', current: 1, max: 1 };
	item.flags = { nimble: { chargePools: { focus: pool } } };
	item.rules.set('pool', {
		type: 'chargePool',
		id: 'pool',
		identifier: 'focus',
		label: 'Focus',
		scope: 'item',
		max: '1',
		initial: 'max',
	});
	item.rules.set('charge', {
		type: 'chargeConsumer',
		id: 'charge',
		poolIdentifier: 'focus',
		poolScope: 'item',
		cost: '1',
		appliesTo: () => true,
	});
	actor.items.contents.push(item);
	return pool;
}

/** The hero's class pays for its spells from an empty pool, and can overdraw it. */
function giveEmptySpellPool(actor: Hero) {
	actor.items.contents.push({
		id: 'class',
		name: 'Class',
		type: 'class',
		system: {
			spellcasting: {
				castAtHighestTier: false,
				cost: { poolIdentifier: 'power', amount: '1', overdraftConsequence: 'halfMaxHpDamage' },
			},
		},
		flags: { nimble: { chargePools: { power: { current: 0, max: 3 } } } },
		rules: new Map([
			[
				'pool',
				{
					type: 'chargePool',
					id: 'pool',
					identifier: 'power',
					label: 'Power',
					scope: 'item',
					max: '3',
					initial: 'max',
					recoveries: [],
				},
			],
		]),
		update: vi.fn(async () => ({})),
	});
}

const rolls: Array<{ formula: string; mana: unknown }> = [];

class FakeDamageRoll {
	formula: string;
	options: Record<string, unknown>;
	primaryDie = {};
	#mana: unknown;

	constructor(formula: string, data: Record<string, unknown>, options = {}) {
		this.formula = formula;
		this.options = options;
		this.#mana = data.mana;
	}

	async evaluate() {
		rolls.push({ formula: this.formula, mana: this.#mana });
		return this;
	}

	toJSON() {
		return { formula: this.formula, total: 6 };
	}
}

const dialog = {
	result: { rollMode: 0 } as Record<string, unknown> | null,
	/** The results of the next windows, in order. Then `result`. */
	results: [] as Array<Record<string, unknown> | null>,
	opened: [] as Array<Record<string, unknown>>,
	/** Runs while the window is open, before the player closes it. */
	whileOpen: null as (() => void) | null,
};

function FakeDialog(_actor: unknown, _item: unknown, _title: string, data: object) {
	dialog.opened.push(data as Record<string, unknown>);
	dialog.whileOpen?.();
	const result = dialog.results.length > 0 ? dialog.results.shift() : dialog.result;
	return { render: async () => undefined, promise: Promise.resolve(result ?? null) };
}

const confirm = () => foundry.applications.api.DialogV2.confirm as unknown as Mock;

function notices(): string[] {
	return [
		...vi.mocked(ui.notifications!.error).mock.calls,
		...vi.mocked(ui.notifications!.warn).mock.calls,
	].map(([message]) => String(message));
}

let saved: Record<string, unknown>;

beforeEach(() => {
	saved = {
		settings: globals.game.settings,
		combat: globals.game.combat,
		targets: globals.game.user.targets,
		fromUuidSync: globals.fromUuidSync,
		dependencies: { ...testDependencies },
	};
	rolls.length = 0;
	dialog.result = { rollMode: 0 };
	dialog.opened = [];
	dialog.results = [];
	dialog.whileOpen = null;
	Object.assign(testDependencies, {
		SpellUpcastDialog: FakeDialog,
		ItemActivationConfigDialog: FakeDialog,
		DamageRoll: FakeDamageRoll,
	});
	const on = new Set([
		'automation.resourceSpending',
		'automation.actionTracking',
		'automation.applyRuleEffects',
	]);
	globals.game.settings = { get: (_scope: string, key: string) => on.has(key) };
	vi.mocked(Hooks.call).mockReset().mockReturnValue(true);
	confirm().mockReset().mockResolvedValue(true);
	globals.ChatMessage.getSpeaker = vi.fn(() => ({}));
	globals.CONST.CHAT_MESSAGE_STYLES = { OTHER: 0 };
	globals.CONFIG.sounds = { dice: 'dice' };
	vi.mocked(ui.notifications!.error).mockClear();
	vi.mocked(ui.notifications!.warn).mockClear();
});

afterEach(() => {
	globals.game.settings = saved.settings;
	globals.game.combat = saved.combat;
	globals.game.user.targets = saved.targets;
	globals.fromUuidSync = saved.fromUuidSync;
	Object.assign(testDependencies, saved.dependencies);
});

describe('a prepared use', () => {
	/** An attack with a cost, a chosen Fury die, and a held change that it uses. */
	function attack() {
		const actor = hero({ mana: 5 });
		const item = feature(actor);
		giveCost(item, 'mana', 2);
		dialog.result = { rollMode: 0, consumedPoolDice: [{ poolId: FURY, faceIndex: 0 }] };
		return { actor, item };
	}

	it('that is dropped has changed nothing', async () => {
		const { actor, item } = attack();

		const use = await item.prepareUse();

		expect(use).not.toBeNull();
		expect(dialog.opened).toHaveLength(1);
		expect(rolls).toEqual([]);
		expect(actor.update).not.toHaveBeenCalled();
		expect(actor.flags.nimble.dicePools[FURY].faces).toEqual([4, 5]);
		expect(actor.deleteEmbeddedDocuments).not.toHaveBeenCalled();
		expect(item._createActivationCard).not.toHaveBeenCalled();
	});

	it('that is finished rolls, spends its costs, dice and held changes, and gives the card', async () => {
		const { actor, item } = attack();

		const use = await item.prepareUse();
		const card = await use?.finish();

		expect(dialog.opened).toHaveLength(1);
		expect(rolls.map((roll) => roll.formula)).toEqual(['1d8']);
		expect(manaOf(actor)).toBe(3);
		expect(actor.flags.nimble.dicePools[FURY].faces).toEqual([5]);
		expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledWith('ActiveEffect', ['held']);
		expect(item._createActivationCard).toHaveBeenCalledTimes(1);
		expect(card).toMatchObject({
			system: { costs: [{ kind: 'mana', amount: 2, source: 'Wild Strike' }] },
		});
	});

	it('names an unidentified object in its card by its unidentified name', async () => {
		const { name, type, system } = unidentifiedRing();
		const ring = itemOf(NimbleObjectItem.prototype, hero(), {
			name,
			type,
			system: { ...system, activation: {}, properties: { selected: [] } },
		});

		const card = await (await ring.prepareUse())?.finish();

		expect(card).toMatchObject({ flavor: 'Hero: Plain Ring' });
	});

	it('rolls with what the creature has before the costs are spent', async () => {
		const actor = hero({ mana: 5 });

		await (await spell(actor).prepareUse())?.finish();

		expect(rolls).toEqual([{ formula: '1d8', mana: 5 }]);
		expect(manaOf(actor)).toBe(3);
	});

	it('rolls against the targets it had when its window closed', async () => {
		const target = (id: string) => ({ document: { uuid: `Token.${id}` }, actor: null });
		globals.game.user.targets = new Set([target('first')]);

		const use = await feature(hero()).prepareUse();
		globals.game.user.targets.add(target('second'));
		const card = await use.finish();

		expect(card.rolls).toHaveLength(1);
		expect(card.rolls[0].options).not.toHaveProperty('multiTarget');
	});

	it('gives its card and its hooks the targets that its rolls had', async () => {
		const target = (id: string) => ({ document: { uuid: `Token.${id}` }, actor: null });
		const first = target('first');
		globals.game.user.targets = new Set([first]);
		const item = feature(hero());

		const use = await item.prepareUse();
		globals.game.user.targets.add(target('second'));
		const card = await use.finish();

		expect(card.system.targets).toEqual(['Token.first']);
		const [, , , hookContext] = item._createActivationCard.mock.calls[0];
		expect(hookContext.targets).toEqual([first]);
	});

	it('of a macro runs the macro only when it is finished', async () => {
		const actor = hero();
		const { item, makeCard } = macroFeature(actor, 'actor.macroRuns = (actor.macroRuns ?? 0) + 1;');

		const use = await item.prepareUse({ executeMacro: true });
		expect(actor).not.toHaveProperty('macroRuns');

		expect(await use?.finish()).toBeNull();
		expect(actor).toHaveProperty('macroRuns', 1);
		expect(makeCard).not.toHaveBeenCalled();
	});
});

describe('a use of an Unusable item', () => {
	const refusals = () => notices().filter((text) => text.endsWith(': Unusable while transformed'));

	it('is refused with the reason before its window opens, and spends nothing', async () => {
		const actor = hero({ mana: 5 });
		const fireBolt = spell(actor);
		fireBolt.unusable = UNUSABLE_REASON;

		expect(await fireBolt.prepareUse()).toBeNull();

		expect(refusals()).toEqual(['Fire Bolt: Unusable while transformed']);
		expect(dialog.opened).toEqual([]);
		expect(manaOf(actor)).toBe(5);

		fireBolt.unusable = null;
		await (await fireBolt.prepareUse())?.finish();
		expect(manaOf(actor)).toBe(3);
	});

	it('is refused when the Form starts while its window is open', async () => {
		const actor = hero({ mana: 5 });
		const fireBolt = spell(actor);
		dialog.whileOpen = () => {
			fireBolt.unusable = UNUSABLE_REASON;
		};

		expect(await fireBolt.prepareUse()).toBeNull();

		expect(dialog.opened).toHaveLength(1);
		expect(refusals()).toHaveLength(1);
		expect(manaOf(actor)).toBe(5);
	});

	it('of a macro is refused too', async () => {
		const actor = hero();
		const { item } = macroFeature(actor, 'actor.macroRuns = 1;');
		item.unusable = UNUSABLE_REASON;

		expect(await item.prepareUse({ executeMacro: true })).toBeNull();
		expect(refusals()).toHaveLength(1);
	});

	it('goes on in a Form that keeps the item', async () => {
		const actor = hero({ mana: 5 });
		setEffects(actor, ...actor.effects, wolfForm({ ...NOTHING_KEPT, spells: true }));
		const kept = Object.assign(spell(actor), { unusable: null });

		await (await kept.prepareUse())?.finish();

		expect(refusals()).toEqual([]);
		expect(manaOf(actor)).toBe(3);
	});
});

describe('a use of an item that needs a summon in play', () => {
	function needsSpirit(actor: Hero) {
		const item = feature(actor);
		Object.assign(actor.system, {
			summonNeeds: [{ itemId: item.id, summonIdentifier: 'spirit' }],
			summons: [{ identifier: 'spirit', source: 'Lifebinding Spirit' }],
		});
		return item;
	}

	function spiritUse(remaining = 2, upcastSteps = 2) {
		const actor = hero();
		const item = needsSpirit(actor);
		Object.assign(actor.system, {
			summonNeeds: [
				{ itemId: item.id, summonIdentifier: 'lifebinding-spirit', scaleWithSummon: true },
			],
		});
		const cast = {
			id: 'cast',
			summonIdentifier: 'lifebinding-spirit',
			count: 1,
			tokenIds: [],
			upcastSteps,
			usePools: [
				{
					identifier: 'heals',
					unit: 'heal',
					remaining,
					max: upcastSteps + 1,
					dismissWhenEmpty: true,
				},
			],
			appliedDeltas: [{ operation: 'increaseDieSize', value: 1, maxDieFaces: 12 }],
		};
		let casts = [cast];
		actor.getFlag = (_scope?: string, key?: string) =>
			key === 'activeSummons' ? casts : undefined;
		Object.assign(actor, {
			setFlag: async (_scope: string, _key: string, value: typeof casts) => {
				casts = value;
			},
		});
		Object.assign(item.system.activation, {
			chooseOne: true,
			effects: [
				{ ...DAMAGE, formula: '1d6', damageType: 'radiant' },
				{
					id: 'heal',
					type: 'healing',
					healingType: 'healing',
					formula: '1d6',
					usePool: { source: 'summon', identifier: 'heals' },
				},
			],
		});
		return {
			item,
			casts: () => casts,
			replace: () => {
				casts = [{ ...cast, id: 'new' }];
			},
		};
	}

	it.each([
		[0, 6],
		[1, 8],
		[2, 10],
		[3, 12],
		[4, 12],
	])('steps both dice for %i upcast steps', async (steps, faces) => {
		const { item } = spiritUse(steps + 1, steps);
		dialog.result = null;
		expect(await item.activate()).toBeNull();
		const formula = `1d${faces}`;
		expect(dialog.opened[0].effectChoices).toEqual([
			{ id: 'dmg', label: `Attack: ${formula} Radiant` },
			{
				id: 'heal',
				label: `Heal: ${formula}`,
				healing: true,
				uses: { unit: 'heal', remaining: steps + 1, max: steps + 1 },
			},
		]);
	});

	it('scales both choices but spends only a posted heal, once per use', async () => {
		const { item, casts } = spiritUse();
		dialog.result = { rollMode: 0, effectChoice: 'dmg' };
		await item.activate();
		expect(dialog.opened[0].effectChoices).toEqual([
			{ id: 'dmg', label: 'Attack: 1d10 Radiant' },
			{
				id: 'heal',
				label: 'Heal: 1d10',
				healing: true,
				uses: { unit: 'heal', remaining: 2, max: 3 },
			},
		]);
		expect(casts()[0].usePools[0].remaining).toBe(2);
		dialog.result = { rollMode: 0, effectChoice: 'heal' };
		item._createActivationCard.mockResolvedValueOnce(null);
		await item.activate();
		expect(casts()[0].usePools[0].remaining).toBe(2);
		await item.activate();
		expect(casts()[0].usePools[0].remaining).toBe(1);
		await item.activate({ fastForward: true, effectChoice: 'heal' });
		expect(casts()).toEqual([]);
	});

	it.each(['feature', 'spell'])(
		'can spend a charge from a single %s option without a summon',
		async (kind) => {
			const actor = hero();
			const item = kind === 'spell' ? spell(actor) : feature(actor);
			giveCharge(actor, item);
			item.rules.delete('charge');
			item.update = async (changes: Record<string, unknown>) => {
				for (const [path, value] of Object.entries(changes))
					foundry.utils.setProperty(item, path, value);
			};
			Object.assign(item.system.activation, {
				chooseOne: true,
				effects: [
					{ ...DAMAGE, id: 'normal' },
					{ ...DAMAGE, id: 'focus', usePool: { source: 'charge', identifier: 'focus' } },
				],
			});
			dialog.result = { rollMode: 0, effectChoice: 'normal' };
			await item.activate();
			expect(item.flags.nimble.chargePools.focus.current).toBe(1);
			dialog.result = { rollMode: 0, effectChoice: 'focus' };
			await item.activate();
			expect(item.flags.nimble.chargePools.focus.current).toBe(0);
			expect(await item.activate()).toBeNull();
			expect(item._createActivationCard).toHaveBeenCalledTimes(2);
		},
	);

	it('runs two homebrew attacks with independent pools, a custom cap and optional dismissal', async () => {
		const { item, casts } = spiritUse(1, 3);
		const cast = casts()[0];
		cast.summonIdentifier = 'iron-fox';
		cast.appliedDeltas[0].maxDieFaces = 8;
		cast.usePools = [
			{ identifier: 'bite', unit: 'attack', remaining: 1, max: 1, dismissWhenEmpty: false },
			{ identifier: 'claw', unit: 'attack', remaining: 2, max: 2, dismissWhenEmpty: true },
		];
		Object.assign(item.actor.system, {
			summonNeeds: [{ itemId: item.id, summonIdentifier: 'iron-fox', scaleWithSummon: true }],
		});
		item.system.activation.effects = ['bite', 'claw'].map((id) => ({
			...DAMAGE,
			id,
			formula: '1d6',
			usePool: { source: 'summon', identifier: id },
		}));
		dialog.result = { rollMode: 0, effectChoice: 'bite' };
		await item.activate();
		expect(dialog.opened[0].effectChoices).toMatchObject([
			{ label: expect.stringContaining('1d8') },
			{ label: expect.stringContaining('1d8') },
		]);
		expect(casts()[0].usePools.map((pool) => pool.remaining)).toEqual([0, 2]);
		expect(await item.activate({ fastForward: true, effectChoice: 'bite' })).toBeNull();
		await item.activate({ fastForward: true, effectChoice: 'claw' });
		expect(casts()[0].usePools.map((pool) => pool.remaining)).toEqual([0, 1]);
		await item.activate({ fastForward: true, effectChoice: 'claw' });
		expect(casts()).toEqual([]);
	});

	it('refuses a stale window when the spirit was recast', async () => {
		const { item, casts, replace } = spiritUse();
		dialog.result = { rollMode: 0, effectChoice: 'heal' };
		dialog.whileOpen = replace;
		expect(await item.activate()).toBeNull();
		expect(item._createActivationCard).not.toHaveBeenCalled();
		expect(casts()[0].usePools[0].remaining).toBe(2);
	});

	it('cannot post a second heal for the last use', async () => {
		const { item, casts } = spiritUse(1);
		dialog.result = { rollMode: 0, effectChoice: 'heal' };
		const first = await item.prepareUse();
		const second = await item.prepareUse();
		await Promise.all([first.finish(), second.finish()]);
		expect(item._createActivationCard).toHaveBeenCalledTimes(1);
		expect(casts()).toEqual([]);
	});

	it('is refused, naming what summons it, while nothing of its is in play', async () => {
		const actor = hero({ mana: 5 });

		expect(await needsSpirit(actor).prepareUse()).toBeNull();

		expect(notices()).toEqual(['No summon from Lifebinding Spirit in play']);
		expect(dialog.opened).toEqual([]);
	});

	it('goes ahead once a cast of that summon is in play', async () => {
		const actor = hero({ mana: 5 });
		const item = needsSpirit(actor);
		actor.getFlag = (() => [
			{ id: 'cast1', summonIdentifier: 'spirit', count: 1, tokenIds: ['t1'] },
		]) as typeof actor.getFlag;

		expect(await item.prepareUse()).not.toBeNull();

		expect(notices()).toEqual([]);
	});
});

describe('a use of an item whose effect is a transformation', () => {
	/** Fire Bolt also puts Beastshift on its target, which turns it into `creatureUuid`. */
	function shiftingSpell(actor: Hero, creatureUuid: string) {
		const item = spell(actor, {
			effects: [
				{ ...DAMAGE },
				{ id: 'apply', type: 'applyEffect', effectId: 'shift', recipient: 'targets' },
			],
		});
		const creature = { uuid: creatureUuid, name: 'Owl', img: null };
		item.effects = new Map([
			['shift', { name: 'Beastshift', system: { transformation: { creature } } }],
		]);
		return item;
	}

	beforeEach(() => {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async (uuid: string) =>
				uuid === 'Actor.Owl'
					? { uuid, type: 'npc', system: { attributes: { sizeCategory: 'tiny' }, details: {} } }
					: null,
			),
		);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('is refused with the reason before its window opens when the creature cannot be found', async () => {
		const actor = hero({ mana: 5 });

		expect(await shiftingSpell(actor, 'Actor.gone').prepareUse()).toBeNull();

		expect(notices()).toEqual(['Fire Bolt: The creature cannot be found.']);
		expect(dialog.opened).toEqual([]);
		expect(manaOf(actor)).toBe(5);
	});

	it('is refused too when the effect is on another item, such as one in a compendium', async () => {
		const actor = hero({ mana: 5 });
		const other = {
			uuid: 'Compendium.world.forms.Item.potion',
			effects: new Map([
				['shift', { system: { transformation: { creature: { uuid: 'Actor.gone' } } } }],
			]),
		};
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async (uuid: string) => (uuid === other.uuid ? other : null)),
		);
		const item = spell(actor, {
			effects: [
				{ ...DAMAGE },
				{
					id: 'apply',
					type: 'applyEffect',
					effectId: 'shift',
					effectItemUuid: other.uuid,
					recipient: 'targets',
				},
			],
		});

		expect(await item.prepareUse()).toBeNull();

		expect(notices()).toEqual(['Fire Bolt: The creature cannot be found.']);
		expect(manaOf(actor)).toBe(5);
	});

	it('goes on when the creature is there', async () => {
		const actor = hero({ mana: 5 });

		await (await shiftingSpell(actor, 'Actor.Owl').prepareUse())?.finish();

		expect(notices()).toEqual([]);
		expect(manaOf(actor)).toBe(3);
	});
});

describe('a use of an item whose Form comes from a list of creatures', () => {
	const owl = { uuid: 'Actor.Owl', name: 'Owl', img: 'owl.webp' };
	const rat = { uuid: 'Actor.Rat', name: 'Rat', img: 'rat.webp' };
	const gone = { uuid: 'Actor.gone', name: 'Gone', img: null };
	const creatures: Record<string, object> = {
		'Actor.Owl': {
			...owl,
			type: 'npc',
			system: {
				attributes: {
					sizeCategory: 'tiny',
					armor: 'none',
					hp: { max: 8 },
					movement: { walk: 1, fly: 10 },
				},
				details: { level: '1/4' },
			},
		},
		'Actor.Rat': {
			...rat,
			type: 'npc',
			system: {
				attributes: {
					sizeCategory: 'tiny',
					armor: 'none',
					hp: { max: 4 },
					movement: { walk: 4, climb: 4 },
				},
				details: { level: '1/4' },
			},
		},
	};
	const smallWindow = { opened: [] as Record<string, unknown>[], result: null as unknown };

	/** `withDamage`: the item also rolls, so its own window opens. */
	function shifter(list: object[], { withDamage = false, choice = 'list' } = {}) {
		const actor = hero({ mana: 5 });
		const item = itemOf(NimbleFeatureItem.prototype, actor, {
			name: 'Beastshift',
			type: 'feature',
			system: {
				identifier: 'beastshift',
				activation: {
					effects: [
						...(withDamage ? [{ ...DAMAGE }] : []),
						{ id: 'apply', type: 'applyEffect', effectId: 'shift', recipient: 'self' },
					],
					targets: { count: 0 },
				},
				properties: { selected: [] },
			},
		});
		item.effects = new Map([
			[
				'shift',
				{
					name: 'Beastshift',
					system: { transformation: { creatureChoice: choice, creature: null, creatures: list } },
				},
			],
		]);
		return { actor, item };
	}

	const chosenOn = (item: { _createActivationCard: ReturnType<typeof vi.fn> }) => {
		const card = item._createActivationCard.mock.calls[0]?.[0] as {
			system: { activation: { effects: { id: string; formCreature?: unknown }[] } };
		};
		return card.system.activation.effects.find(({ id }) => id === 'apply')?.formCreature;
	};

	beforeEach(() => {
		smallWindow.opened = [];
		smallWindow.result = null;
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async (uuid: string) => creatures[uuid] ?? null),
		);
		Object.assign(testDependencies, {
			openActorTransformCreatureWindow: async (_actor: unknown, data: Record<string, unknown>) => {
				smallWindow.opened.push(data);
				return smallWindow.result;
			},
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('asks in its own window, with the creatures that can be found, and the card has the choice', async () => {
		// Each row: level, size, HP and each Speed other than Walk.
		const { item } = shifter([owl, gone, rat], { withDamage: true });
		dialog.result = { rollMode: 0, formCreatures: { apply: rat.uuid } };

		await (await item.prepareUse())?.finish();

		expect(dialog.opened[0]?.actorTransformQuestions).toEqual([
			{
				nodeId: 'apply',
				options: [
					{ ...owl, info: 'Level 1/4, Tiny, HP 8, Fly 10' },
					{ ...rat, info: 'Level 1/4, Tiny, HP 4, Climb 4' },
				],
			},
		]);
		expect(smallWindow.opened).toEqual([]);
		expect(chosenOn(item)).toEqual(rat);
	});

	it('asks in the cast window of a spell', async () => {
		const actor = hero({ mana: 5 });
		const item = spell(actor, {
			effects: [{ id: 'apply', type: 'applyEffect', effectId: 'shift', recipient: 'self' }],
		});
		item.effects = new Map([
			[
				'shift',
				{
					name: 'Beastshift',
					system: {
						transformation: { creatureChoice: 'list', creature: null, creatures: [owl, rat] },
					},
				},
			],
		]);
		dialog.result = { rollMode: 0, formCreatures: { apply: rat.uuid } };

		await (await item.prepareUse())?.finish();

		expect(dialog.opened[0]?.actorTransformQuestions).toEqual([
			expect.objectContaining({ nodeId: 'apply' }),
		]);
		expect(smallWindow.opened).toEqual([]);
		expect(chosenOn(item)).toEqual(rat);
	});

	it('opens a small window with the list when the item has no window, also on a quick use', async () => {
		const { item } = shifter([owl, rat]);
		smallWindow.result = { formCreatures: { apply: owl.uuid } };

		await (await item.prepareUse({ fastForward: true }))?.finish();

		expect(dialog.opened).toEqual([]);
		expect(smallWindow.opened).toEqual([
			expect.objectContaining({
				title: 'Beastshift',
				questions: [expect.objectContaining({ nodeId: 'apply' })],
			}),
		]);
		expect(chosenOn(item)).toEqual(owl);
	});

	it('asks nothing when only one creature can be found', async () => {
		const { item } = shifter([gone, rat]);

		await (await item.prepareUse())?.finish();

		expect(smallWindow.opened).toEqual([]);
		expect(chosenOn(item)).toEqual(rat);
	});

	it('spends nothing when the player closes the small window', async () => {
		const { actor, item } = shifter([owl, rat]);
		giveCost(item, 'mana', 2);

		expect(await item.prepareUse()).toBeNull();
		expect(manaOf(actor)).toBe(5);
		expect(item._createActivationCard).not.toHaveBeenCalled();
	});

	it('is refused with the reason, and spends nothing, when the list is empty', async () => {
		const { actor, item } = shifter([]);
		giveCost(item, 'mana', 2);

		expect(await item.prepareUse()).toBeNull();
		expect(notices()).toEqual(['Beastshift: The list of creatures is empty.']);
		expect(manaOf(actor)).toBe(5);
	});

	it('is refused when no creature of the list can be found', async () => {
		const { item } = shifter([gone]);

		expect(await item.prepareUse()).toBeNull();
		expect(notices()).toEqual(['Beastshift: The creature cannot be found.']);
	});

	it("refuses a change of the user's own Form that has no End transformation, and spends nothing", async () => {
		const { actor, item } = shifter([owl]);
		const wolf = wolfForm();
		setEffects(actor, ...actor.effects, {
			...wolf,
			system: { ...wolf.system, form: { ...wolf.system.form, endable: false } },
		});
		giveCost(item, 'mana', 2);

		expect(await item.prepareUse()).toBeNull();
		expect(notices()).toEqual(['Beastshift: The current Form has no End transformation.']);
		expect(manaOf(actor)).toBe(5);
	});

	it("goes on to change the user's own Form that has End transformation", async () => {
		const { actor, item } = shifter([owl]);
		setEffects(actor, ...actor.effects, wolfForm());

		await (await item.prepareUse())?.finish();

		expect(notices()).toEqual([]);
		expect(chosenOn(item)).toEqual(owl);
	});

	it('asks nothing for a Form with no creature', async () => {
		const { item } = shifter([], { choice: 'none' });

		await (await item.prepareUse())?.finish();

		expect(notices()).toEqual([]);
		expect(smallWindow.opened).toEqual([]);
		expect(chosenOn(item)).toBeUndefined();
	});
});

describe('a use that is stopped before its rolls', () => {
	it('has a window that the player closed', async () => {
		dialog.result = null;

		expect(await spell(hero()).prepareUse()).toBeNull();
		expect(rolls).toEqual([]);
	});

	it('costs more mana than the creature has', async () => {
		const actor = hero({ mana: 1 });

		expect(await spell(actor).prepareUse()).toBeNull();

		expect(rolls).toEqual([]);
		expect(actor.update).not.toHaveBeenCalled();
		expect(notices()).toEqual(['Fire Bolt needs 2 mana, but only 1 is available.']);
	});

	it('costs more actions than the creature has, after the options', async () => {
		const confirmActions = vi.fn(async () => false);

		expect(await spell(hero()).prepareUse({ confirmActions })).toBeNull();

		expect(dialog.opened).toHaveLength(1);
		expect(confirmActions).toHaveBeenCalledTimes(1);
		expect(Hooks.call).not.toHaveBeenCalled();
		expect(rolls).toEqual([]);
	});

	it('is refused by a preUseItem listener, before the costs are checked', async () => {
		vi.mocked(Hooks.call).mockReturnValue(false);

		expect(await spell(hero({ mana: 1 })).prepareUse()).toBeNull();

		expect(rolls).toEqual([]);
		expect(notices()).toEqual([]);
	});

	it('has no macro to run', async () => {
		const { item } = macroFeature(hero());

		expect(await item.prepareUse({ executeMacro: true })).toBeNull();

		expect(notices()).toEqual(['There is no macro configured for Wild Strike.']);
	});
});

describe('a use of an item whose Form has features to choose', () => {
	const smallWindow = { opened: [] as Record<string, unknown>[], result: null as unknown };
	const boon = (name: string, group = 'chimeric-boon') => ({
		id: name.toLowerCase(),
		uuid: `Actor.hero.Item.${name.toLowerCase()}`,
		name,
		img: `${name.toLowerCase()}.webp`,
		type: 'feature',
		flags: {},
		rules: new Map(),
		system: { group, identifier: name.toLowerCase(), description: `<p>${name} <b>text</b>.</p>` },
	});
	const winged = boon('Winged');
	const climber = boon('Climber');
	const thickHide = {
		uuid: 'Item.thick-hide',
		name: 'Thick Hide',
		img: 'hide.webp',
		system: { description: '<p>+2 armor.</p>' },
	};

	/** `features`: the Features to choose of the Form; `withDamage`: the item also rolls, so its own window opens. */
	function shifter(
		features: Record<string, unknown>,
		{ withDamage = false, recipient = 'self' } = {},
	) {
		const actor = hero({ mana: 5 });
		actor.items.push(winged, climber, boon('Rage', 'berserker'));
		const item = itemOf(NimbleFeatureItem.prototype, actor, {
			name: 'Fearsome Beast',
			type: 'feature',
			system: {
				identifier: 'fearsome-beast',
				activation: {
					effects: [
						...(withDamage ? [{ ...DAMAGE }] : []),
						{ id: 'apply', type: 'applyEffect', effectId: 'shift', recipient },
					],
					targets: { count: 0 },
				},
				properties: { selected: [] },
			},
		});
		item.effects = new Map([
			[
				'shift',
				{
					name: 'Fearsome Beast',
					system: {
						transformation: {
							creatureChoice: 'none',
							creature: null,
							creatures: [],
							features: { from: 'none', group: '', items: [], count: 1, ...features },
						},
					},
				},
			],
		]);
		return { actor, item };
	}

	/** Master of Forms: More Features to Choose for a group or for forms. */
	function moreFeatures(actor: Hero, data: Record<string, unknown>) {
		const rule = new MoreFeaturesToChooseRule({ type: 'moreFeaturesToChoose' } as never, {
			strict: false,
		});
		Object.assign(rule, {
			id: 'more',
			type: 'moreFeaturesToChoose',
			disabled: false,
			featureGroup: '',
			forms: [],
			amount: '1',
			...data,
		});
		Object.defineProperty(rule, 'parent', {
			get: () => ({ actor, isEmbedded: true, getDomain: () => new Set<string>() }),
			configurable: true,
		});
		vi.spyOn(rule as unknown as { test(): boolean }, 'test').mockReturnValue(true);
		actor.rules.push(rule);
	}

	const chosenOn = (item: { _createActivationCard: ReturnType<typeof vi.fn> }) => {
		const card = item._createActivationCard.mock.calls[0]?.[0] as {
			system: { activation: { effects: { id: string; formFeatures?: unknown }[] } };
		};
		return card.system.activation.effects.find(({ id }) => id === 'apply')?.formFeatures;
	};

	const option = (feature: { uuid: string; name: string; img: string }, text: string) => ({
		uuid: feature.uuid,
		name: feature.name,
		img: feature.img,
		text,
	});

	beforeEach(() => {
		smallWindow.opened = [];
		smallWindow.result = null;
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async (uuid: string) => (uuid === thickHide.uuid ? thickHide : null)),
		);
		Object.assign(testDependencies, {
			openActorTransformCreatureWindow: async (_actor: unknown, data: Record<string, unknown>) => {
				smallWindow.opened.push(data);
				return smallWindow.result;
			},
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('asks nothing with None', async () => {
		const { item } = shifter({ from: 'none' });

		await (await item.prepareUse({ fastForward: true }))?.finish();

		expect(smallWindow.opened).toEqual([]);
		expect(chosenOn(item)).toBeUndefined();
	});

	it("shows the features of the group that the user has, with their name and text, and the card has the user's choice", async () => {
		const { item } = shifter({ from: 'group', group: 'chimeric-boon' }, { withDamage: true });
		dialog.result = { rollMode: 0, formFeatures: { apply: [climber.uuid] } };

		await (await item.prepareUse())?.finish();

		expect(dialog.opened[0]?.actorTransformQuestions).toEqual([
			{
				nodeId: 'apply',
				options: [],
				features: {
					heading: 'Chimeric Boon',
					max: 1,
					options: [option(winged, 'Winged text.'), option(climber, 'Climber text.')],
				},
			},
		]);
		expect(chosenOn(item)).toEqual([climber.uuid]);
	});

	it('shows the items of a list, also those that the user does not have, and leaves out what cannot be found', async () => {
		const gone = { uuid: 'Item.gone', name: 'Gone', img: null };
		const { item } = shifter(
			{ from: 'list', items: [thickHide, gone], count: 2 },
			{ withDamage: true },
		);
		dialog.result = { rollMode: 0, formFeatures: { apply: [thickHide.uuid] } };

		await (await item.prepareUse())?.finish();

		expect(dialog.opened[0]?.actorTransformQuestions).toEqual([
			expect.objectContaining({
				features: {
					heading: 'Features to choose',
					max: 2,
					options: [option(thickHide, '+2 armor.')],
				},
			}),
		]);
		expect(chosenOn(item)).toEqual([thickHide.uuid]);
	});

	it('still opens a window on a quick use, and the player can choose none', async () => {
		const { item } = shifter({ from: 'group', group: 'chimeric-boon' });
		smallWindow.result = { formFeatures: { apply: [] } };

		await (await item.prepareUse({ fastForward: true }))?.finish();

		expect(smallWindow.opened).toEqual([
			expect.objectContaining({
				title: 'Fearsome Beast',
				questions: [expect.objectContaining({ nodeId: 'apply' })],
			}),
		]);
		expect(chosenOn(item)).toEqual([]);
	});

	it('keeps no more than the limit, and only features that it offered', async () => {
		const { item } = shifter({ from: 'group', group: 'chimeric-boon' }, { withDamage: true });
		dialog.result = {
			rollMode: 0,
			formFeatures: { apply: [winged.uuid, climber.uuid, 'Actor.hero.Item.rage'] },
		};

		await (await item.prepareUse())?.finish();

		expect(chosenOn(item)).toEqual([winged.uuid]);
	});

	it('adds More Features to Choose for its group and for its forms, read when the window opens', async () => {
		const { actor, item } = shifter(
			{ from: 'group', group: 'chimeric-boon' },
			{ withDamage: true },
		);
		moreFeatures(actor, { featureGroup: 'chimeric-boon', amount: '1' });
		moreFeatures(actor, { forms: ['fearsome-beast'], amount: '@mana - 3' });
		moreFeatures(actor, { featureGroup: 'combat-tactics', amount: '5' });
		dialog.result = { rollMode: 0, formFeatures: { apply: [] } };

		await (await item.prepareUse())?.finish();

		expect(dialog.opened[0]?.actorTransformQuestions).toEqual([
			expect.objectContaining({ features: expect.objectContaining({ max: 4 }) }),
		]);
	});

	it('asks nothing for a feature group when the Form goes on other creatures, but asks for a list', async () => {
		const group = shifter({ from: 'group', group: 'chimeric-boon' }, { recipient: 'target' });

		await (await group.item.prepareUse({ fastForward: true }))?.finish();

		expect(smallWindow.opened).toEqual([]);
		const list = shifter({ from: 'list', items: [thickHide] }, { recipient: 'target' });
		smallWindow.result = { formFeatures: { apply: [thickHide.uuid] } };

		await (await list.item.prepareUse({ fastForward: true }))?.finish();

		expect(chosenOn(list.item)).toEqual([thickHide.uuid]);
	});

	it('asks nothing when the limit is 0 or there is nothing to choose', async () => {
		const none = shifter({ from: 'group', group: 'chimeric-boon', count: 0 });
		const empty = shifter({ from: 'group', group: 'nothing-here' });

		await (await none.item.prepareUse({ fastForward: true }))?.finish();
		await (await empty.item.prepareUse({ fastForward: true }))?.finish();

		expect(smallWindow.opened).toEqual([]);
	});
});

describe('a use that goes beyond what the creature has', () => {
	function costly(mana: number) {
		const actor = hero({ mana });
		const item = feature(actor);
		giveCost(item, 'mana', 3);
		return { actor, item };
	}

	it('asks in the first part, and not again in the second', async () => {
		const { actor, item } = costly(2);

		const use = await item.prepareUse();
		expect(confirm()).toHaveBeenCalledTimes(1);
		expect(actor.update).not.toHaveBeenCalled();
		expect(actor.applyDamage).not.toHaveBeenCalled();

		await use.finish();
		expect(confirm()).toHaveBeenCalledTimes(1);
		expect(manaOf(actor)).toBe(0);
		expect(actor.applyDamage).toHaveBeenCalledWith(10);
	});

	it('asks to overdraw a spell pool in the first part, and not again in the second', async () => {
		const actor = hero();
		giveEmptySpellPool(actor);

		const use = await spell(actor).prepareUse();
		expect(confirm()).toHaveBeenCalledTimes(1);
		expect(actor.applyDamage).not.toHaveBeenCalled();

		await use.finish();
		expect(confirm()).toHaveBeenCalledTimes(1);
		expect(actor.applyDamage).toHaveBeenCalledWith(10);
		expect(manaOf(actor)).toBe(5);
	});

	it('stops before its rolls when the player declines', async () => {
		const { actor, item } = costly(2);
		confirm().mockResolvedValue(false);

		expect(await item.prepareUse()).toBeNull();

		expect(rolls).toEqual([]);
		expect(actor.update).not.toHaveBeenCalled();
		expect(notices()).toEqual([]);
	});

	it('asks in the second part when the creature had enough in the first', async () => {
		const { actor, item } = costly(3);
		confirm().mockResolvedValue(false);

		const use = await item.prepareUse();
		expect(confirm()).not.toHaveBeenCalled();
		actor.system.resources.mana.current = 1;

		expect(await use.finish()).toBeNull();
		expect(confirm()).toHaveBeenCalledTimes(1);
		expect(manaOf(actor)).toBe(1);
		expect(actor.applyDamage).not.toHaveBeenCalled();
		expect(item._createActivationCard).not.toHaveBeenCalled();
	});

	it('asks again in the second part when another cost goes beyond too', async () => {
		const { actor, item } = costly(2);
		giveCost(item, 'hp', 5);

		const use = await item.prepareUse();
		expect(confirm()).toHaveBeenCalledTimes(1);
		actor.system.attributes.hp.value = 4;
		confirm().mockResolvedValue(false);

		expect(await use.finish()).toBeNull();
		expect(confirm()).toHaveBeenCalledTimes(2);
		expect(manaOf(actor)).toBe(2);
		expect(actor.system.attributes.hp.value).toBe(4);
		expect(actor.applyDamage).not.toHaveBeenCalled();
	});
});

describe('a prepared use that the creature can no longer cover is refused, and spends nothing', () => {
	it('when the mana is gone', async () => {
		const actor = hero({ mana: 5 });
		const item = spell(actor);

		const use = await item.prepareUse();
		actor.system.resources.mana.current = 1;

		expect(await use.finish()).toBeNull();
		expect(manaOf(actor)).toBe(1);
		expect(item._createActivationCard).not.toHaveBeenCalled();
		expect(notices()).toEqual(['Fire Bolt needs 2 mana, but only 1 is available.']);
	});

	it('when the charge is gone', async () => {
		const actor = hero({ mana: 5 });
		const item = spell(actor);
		const pool = giveCharge(actor, item);

		const use = await item.prepareUse();
		pool.current = 0;

		expect(await use.finish()).toBeNull();
		expect(manaOf(actor)).toBe(5);
		expect(item._createActivationCard).not.toHaveBeenCalled();
		expect(notices()).toHaveLength(1);
	});
});

/** A real character on its turn, so its private steps run. */
function fighter({ actions = 3, attacks = 0 } = {}) {
	const character = new NimbleCharacter({ _id: 'hero', type: 'character' } as never);
	const actor = live(Object.assign(character, heroData()) as never) as Hero;
	const combatant = {
		id: 'turn',
		actorId: actor.id,
		system: { actions: { base: { current: actions } } },
		attacks: { round: 1, turn: 0, count: attacks },
		getFlag: () => combatant.attacks,
		setFlag: vi.fn(async (_scope: string, _key: string, value: typeof combatant.attacks) => {
			combatant.attacks = value;
		}),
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
		combatant,
		combatants: Object.assign([combatant], {
			get: (id: string) => (id === combatant.id ? combatant : undefined),
		}),
	};
	const item = spell(actor, { cost: { type: 'action', quantity: 2 } });
	actor.items.get = () => item;
	const prepare = (options = {}) =>
		NimbleCharacter.prototype.prepareItemUse.call(actor as never, 'Fire Bolt', options);
	return { actor, combatant, item, prepare };
}

describe('a prepared use of a hero in combat', () => {
	it('that is dropped spends no action and counts no attack', async () => {
		const { combatant, prepare } = fighter();

		expect(await prepare()).not.toBeNull();

		expect(combatant.system.actions.base.current).toBe(3);
		expect(combatant.attacks.count).toBe(0);
	});

	it('that is finished spends its actions and counts one attack', async () => {
		const { combatant, prepare } = fighter();

		await (await prepare())?.finish();

		expect(combatant.system.actions.base.current).toBe(1);
		expect(combatant.attacks.count).toBe(1);
	});

	it('that gives no card spends no action and counts no attack', async () => {
		const { combatant, item, prepare } = fighter();
		item._createActivationCard.mockResolvedValue(null);

		expect(await (await prepare())?.finish()).toBeNull();

		expect(combatant.system.actions.base.current).toBe(3);
		expect(combatant.attacks.count).toBe(0);
	});

	it("of a Form's monster ability spends the action that its row shows, and counts one attack", async () => {
		const { actor, combatant, prepare } = fighter();
		const ability = talons(actor);
		actor.items.get = () => ability;

		await (await prepare())?.finish();

		expect(combatant.system.actions.base.current).toBe(2);
		expect(combatant.attacks.count).toBe(1);
	});

	it('asks for missing actions before the window, and a no stops it there', async () => {
		const { prepare } = fighter({ actions: 1 });
		confirm().mockResolvedValue(false);

		expect(await prepare()).toBeNull();

		expect(confirm()).toHaveBeenCalledTimes(1);
		expect(dialog.opened).toEqual([]);
	});

	it('of an Unusable item is refused before it asks for missing actions', async () => {
		const { combatant, item, prepare } = fighter({ actions: 1 });
		item.unusable = UNUSABLE_REASON;

		expect(await prepare()).toBeNull();

		expect(confirm()).not.toHaveBeenCalled();
		expect(notices()).toEqual(['Fire Bolt: Unusable while transformed']);
		expect(combatant.system.actions.base.current).toBe(1);
	});

	it('keeps the Rushed Attack disadvantage it had when it was prepared', async () => {
		const { combatant, prepare } = fighter({ attacks: 1 });

		const use = await prepare();
		combatant.attacks.count = 2;

		expect(dialog.opened[0]).toMatchObject({ rollMode: -1, rushedAttack: 2, spendsActions: 2 });
		await use?.finish();
		expect(dialog.opened).toHaveLength(1);
		expect(combatant.attacks.count).toBe(3);
	});

	it('spends the actions it cost when it was prepared, also when the use ends what cut them', async () => {
		const { actor, combatant, item, prepare } = fighter();
		actor.rules.push({
			type: 'actionCost',
			mode: 'delta',
			priority: 1,
			appliesTo: () => true,
			matchesItem: () => true,
			resolveValue: () => -1,
		});
		item._createActivationCard.mockImplementation(async (card: unknown) => {
			actor.rules.length = 0;
			return card;
		});

		const use = await prepare();
		expect(dialog.opened[0]).toMatchObject({ spendsActions: 1 });
		await use?.finish();

		expect(combatant.system.actions.base.current).toBe(2);
	});

	it('spends nothing from the turn on a free use', async () => {
		const { combatant, prepare } = fighter({ actions: 1 });

		const use = await prepare({
			fastForward: true,
			free: { of: ['mana'], reason: { key: 'For free' } },
		});
		await use?.finish();

		expect(confirm()).not.toHaveBeenCalled();
		expect(dialog.opened).toEqual([]);
		expect(combatant.system.actions.base.current).toBe(1);
		expect(combatant.attacks.count).toBe(1);
	});

	it('as a reaction, spends 1 action, whatever the item costs', async () => {
		const { combatant, prepare } = fighter();

		const use = await prepare({
			fastForward: true,
			free: { of: ['mana'], reason: { key: 'Reaction' }, spendsAction: true, actionCost: 1 },
		});
		await use?.finish();

		expect(combatant.system.actions.base.current).toBe(2);
	});
});

describe('a prepared use of a copy that the hero does not have', () => {
	/** A copy of the spell, made for the hero, but not in its items. */
	function copyOf(actor: Hero) {
		const copy = spell(actor, { cost: { type: 'action', quantity: 2 } });
		actor.items.get = () => undefined;
		return copy;
	}

	const prepareCopy = (actor: Hero, copy: unknown, options = {}) =>
		NimbleCharacter.prototype.prepareUseOf.call(actor as never, copy as never, options);

	it('spends its actions and counts one attack, as a use of an own item does', async () => {
		const { actor, combatant } = fighter();

		await (await prepareCopy(actor, copyOf(actor)))?.finish();

		expect(combatant.system.actions.base.current).toBe(1);
		expect(combatant.attacks.count).toBe(1);
	});

	it('has the Rushed Attack disadvantage', async () => {
		const { actor } = fighter({ attacks: 1 });

		await prepareCopy(actor, copyOf(actor));

		expect(dialog.opened[0]).toMatchObject({ rollMode: -1, rushedAttack: 2, spendsActions: 2 });
	});

	it('that a step does not free of its action spends the actions', async () => {
		const { actor, combatant } = fighter();
		const free = { of: ['mana'], reason: { key: 'Part of' }, spendsAction: true };

		await (await prepareCopy(actor, copyOf(actor), { free }))?.finish();

		expect(combatant.system.actions.base.current).toBe(1);
	});

	it('as a reaction, spends 1 action, though the copy costs 2', async () => {
		const { actor, combatant } = fighter();
		const free = {
			of: ['mana'],
			reason: { key: 'Reaction' },
			spendsAction: true,
			actionCost: 1,
			reaction: true,
		};

		await (await prepareCopy(actor, copyOf(actor), { free, fastForward: true }))?.finish();

		expect(combatant.system.actions.base.current).toBe(2);
	});

	it('is refused when it is Unusable', async () => {
		const { actor, combatant } = fighter();
		const copy = copyOf(actor);
		copy.unusable = UNUSABLE_REASON;

		expect(await prepareCopy(actor, copy)).toBeNull();
		expect(combatant.system.actions.base.current).toBe(3);
	});
});

describe('a use with a Use an Item step before the card', () => {
	const BEAST = { identifier: 'beast', name: 'Beast of the Pack', img: null, uuid: null };

	function step(overrides: Record<string, unknown> = {}) {
		return {
			id: 'use',
			type: 'useItem',
			items: [BEAST],
			when: 'beforeCard',
			text: '',
			freeOf: ['action', 'uses'],
			noTempHp: false,
			parentContext: null,
			parentNode: null,
			...overrides,
		};
	}

	function featureNamed(actor: Hero, name: string, identifier: string, effects: unknown[]) {
		return itemOf(NimbleFeatureItem.prototype, actor, {
			name,
			type: 'feature',
			flags: {},
			system: { identifier, activation: { effects, targets: {} }, properties: { selected: [] } },
		});
	}

	/** Storm Wake costs 2 mana and uses Beast of the Pack, which costs 1 mana, before its card. */
	function stormWake(actor: Hero, node = step()) {
		const inner = featureNamed(actor, 'Beast of the Pack', 'beast', []);
		const outer = featureNamed(actor, 'Storm Wake', 'storm-wake', [node, { ...DAMAGE }]);
		giveCost(outer, 'mana', 2);
		giveCost(inner, 'mana', 1);
		actor.items.contents.push(outer, inner);
		Object.assign(actor, {
			prepareItemUse: (id: string, options: Record<string, unknown>) =>
				(actor.items.contents as any[]).find((item) => item.id === id)?.prepareUse(options) ?? null,
		});
		return { inner, outer };
	}

	let saved: unknown;
	beforeEach(() => {
		saved = { ...useItemStepDependencies };
	});
	afterEach(() => {
		Object.assign(useItemStepDependencies, saved);
	});

	it('uses the second item first, as a free use, and spends the costs of both once', async () => {
		const actor = hero({ mana: 5 });
		const { inner, outer } = stormWake(actor);

		const use = await outer.prepareUse();
		expect(manaOf(actor)).toBe(5);
		await use?.finish();

		expect(manaOf(actor)).toBe(2);
		expect(inner._createActivationCard).toHaveBeenCalledTimes(1);
		expect(outer._createActivationCard).toHaveBeenCalledTimes(1);
		expect(inner._createActivationCard.mock.invocationCallOrder[0]).toBeLessThan(
			outer._createActivationCard.mock.invocationCallOrder[0],
		);
		const innerCard = inner._createActivationCard.mock.calls[0][0];
		expect(innerCard.flags.nimble).toMatchObject({
			freeUseReason: { key: 'NIMBLE.useItemStep.reason', data: { feature: 'Storm Wake' } },
			useChain: ['Item.Storm Wake'],
		});
		expect(outer._createActivationCard.mock.calls[0][0].flags.nimble).not.toHaveProperty(
			'useChain',
		);
	});

	it('spends the variable charges the player asked for, with a fixed cost from the same pool', async () => {
		const actor = hero({ mana: 5 });
		const { outer } = stormWake(actor);
		const pool = { identifier: 'focus', label: 'Focus', current: 3, max: 3, seeded: true };
		outer.flags = { nimble: { chargePools: { focus: pool } } };
		outer.update = vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				const current = foundry.utils.getProperty(outer, path);
				const merged =
					current && typeof current === 'object' && value && typeof value === 'object'
						? foundry.utils.mergeObject(current, value)
						: value;
				foundry.utils.setProperty(outer, path, merged);
			}
		});
		const consumer = { type: 'chargeConsumer', poolIdentifier: 'focus', poolScope: 'item' };
		outer.rules.set('pool', {
			type: 'chargePool',
			id: 'pool',
			identifier: 'focus',
			label: 'Focus',
			scope: 'item',
			max: '3',
			initial: 'max',
		});
		outer.rules.set('fixed', { ...consumer, id: 'fixed', cost: '1' });
		outer.rules.set('variable', { ...consumer, id: 'variable', cost: '1', costMode: 'variable' });
		dialog.result = { rollMode: 0, consumedVariableCharges: [{ poolId: 'focus', count: 2 }] };

		await (await outer.prepareUse())?.finish();

		expect(outer._createActivationCard).toHaveBeenCalledTimes(1);
		expect(outer.flags.nimble.chargePools.focus.current).toBe(0);
	});

	it("does not spend the second item's mana when the step is free of mana", async () => {
		const actor = hero({ mana: 5 });
		const { outer } = stormWake(actor, step({ freeOf: ['action', 'uses', 'mana'] }));

		await (await outer.prepareUse())?.finish();

		expect(manaOf(actor)).toBe(3);
	});

	it("opens the second item's window before the first item's, and a cancel there spends nothing", async () => {
		const actor = hero({ mana: 5 });
		const { inner, outer } = stormWake(actor);
		inner.system.activation.effects = [{ ...DAMAGE, id: 'bite' }];
		dialog.results = [null];

		expect(await outer.prepareUse()).toBeNull();

		expect(dialog.opened).toHaveLength(1);
		expect(manaOf(actor)).toBe(5);
		expect(inner._createActivationCard).not.toHaveBeenCalled();
		expect(outer._createActivationCard).not.toHaveBeenCalled();
	});

	it('spends nothing when the player cancels the window of the first item', async () => {
		const actor = hero({ mana: 5 });
		const { inner, outer } = stormWake(actor);
		dialog.results = [null];

		expect(await outer.prepareUse()).toBeNull();

		expect(manaOf(actor)).toBe(5);
		expect(inner._createActivationCard).not.toHaveBeenCalled();
	});

	it('is refused with the reason, and spends nothing, when the actor has none of the items', async () => {
		const actor = hero({ mana: 5 });
		const { outer } = stormWake(actor, step({ items: [{ ...BEAST, identifier: 'gone' }] }));

		expect(await outer.prepareUse()).toBeNull();

		expect(notices()).toEqual(['Storm Wake: You have none of the items that this uses.']);
		expect(dialog.opened).toEqual([]);
		expect(manaOf(actor)).toBe(5);
	});

	it('leaves out an item that the actor cannot use', async () => {
		const actor = hero({ mana: 5 });
		const { inner, outer } = stormWake(actor);
		inner.unusable = UNUSABLE_REASON;

		expect(await outer.prepareUse()).toBeNull();

		expect(notices()).toEqual(['Storm Wake: You have none of the items that this uses.']);
	});

	it('asks which item to use when the actor has several, and uses the one the player chooses', async () => {
		const actor = hero({ mana: 5 });
		const { outer } = stormWake(actor, step({ items: [BEAST, { ...BEAST, identifier: 'wolf' }] }));
		const wolf = featureNamed(actor, 'Wolf', 'wolf', []);
		actor.items.contents.push(wolf);
		const choose = vi.fn(async (_item: unknown, items: Array<{ name: string }>) => items[1]);
		useItemStepDependencies.chooseStepItem = choose as never;

		await (await outer.prepareUse())?.finish();

		expect(choose.mock.calls[0][1].map((item) => item.name)).toEqual(['Beast of the Pack', 'Wolf']);
		expect(wolf._createActivationCard).toHaveBeenCalledTimes(1);
	});

	it('spends nothing when the player closes the choice', async () => {
		const actor = hero({ mana: 5 });
		const { outer } = stormWake(actor, step({ items: [BEAST, { ...BEAST, identifier: 'wolf' }] }));
		actor.items.contents.push(featureNamed(actor, 'Wolf', 'wolf', []));
		useItemStepDependencies.chooseStepItem = vi.fn(async () => null) as never;

		expect(await outer.prepareUse()).toBeNull();

		expect(manaOf(actor)).toBe(5);
	});

	it('stops with a reason, before anything is spent, when the chain comes back to an item in it', async () => {
		const actor = hero({ mana: 5 });
		const { inner, outer } = stormWake(actor);
		inner.system.activation.effects = [step({ items: [{ ...BEAST, identifier: 'storm-wake' }] })];

		expect(await outer.prepareUse()).toBeNull();

		expect(notices()).toEqual(['Beast of the Pack: Storm Wake is already part of this use.']);
		expect(manaOf(actor)).toBe(5);
	});

	it('gives no temp HP from the second item when the step says so, and keeps its other steps', async () => {
		const actor = hero({ mana: 5 });
		const { inner, outer } = stormWake(actor, step({ noTempHp: true }));
		const shift = { id: 'shift', type: 'applyEffect', effectId: 'form', recipient: 'self' };
		inner.system.activation.effects = [
			{ id: 'temp', type: 'healing', healingType: 'tempHealing', formula: '5', recipient: 'self' },
			{ ...shift, tempHealingNodeId: 'temp' },
		];

		await (await outer.prepareUse())?.finish();

		const innerCard = inner._createActivationCard.mock.calls[0][0];
		expect(innerCard.system.activation.effects).toEqual([
			expect.objectContaining({ ...shift, tempHealingNodeId: null }),
		]);
	});

	it('rolls the steps of the first item after the use of the second item', async () => {
		const actor = hero({ mana: 5 });
		const { inner, outer } = stormWake(actor);
		const rolledBefore: number[] = [];
		inner._createActivationCard.mockImplementation(async (card: unknown) => {
			rolledBefore.push(rolls.length);
			return card;
		});

		await (await outer.prepareUse())?.finish();

		expect(rolledBefore).toEqual([0]);
		expect(rolls.map((roll) => roll.formula)).toEqual(['1d8']);
	});

	describe('of a hero in combat', () => {
		function shiftingFighter(actions: number) {
			const { actor, combatant, item, prepare } = fighter({ actions });
			item.system.activation.effects = [step({ freeOf: ['uses'] }), { ...DAMAGE }];
			const inner = itemOf(NimbleFeatureItem.prototype, actor, {
				name: 'Beast of the Pack',
				type: 'feature',
				flags: {},
				system: {
					identifier: 'beast',
					activation: { cost: { type: 'action', quantity: 1 }, effects: [], targets: {} },
					properties: { selected: [] },
				},
			});
			actor.items.contents.push(inner);
			Object.assign(actor.items, { get: (id: string) => (id === inner.id ? inner : item) });
			return { combatant, inner, prepare };
		}

		it('spends the actions of both items once, and counts only the attack', async () => {
			const { combatant, inner, prepare } = shiftingFighter(3);

			await (await prepare())?.finish();

			expect(confirm()).not.toHaveBeenCalled();
			expect(inner._createActivationCard).toHaveBeenCalledTimes(1);
			expect(combatant.system.actions.base.current).toBe(0);
			expect(combatant.attacks.count).toBe(1);
		});

		it('checks the actions of both items once, and a no spends nothing', async () => {
			const { combatant, inner, prepare } = shiftingFighter(2);
			confirm().mockResolvedValue(false);

			expect(await prepare()).toBeNull();

			expect(confirm()).toHaveBeenCalledTimes(1);
			expect(inner._createActivationCard).not.toHaveBeenCalled();
			expect(combatant.system.actions.base.current).toBe(2);
		});
	});

	it("gives back the first item's costs when the second item can no longer be used at the finish", async () => {
		const actor = hero({ mana: 5 });
		const { inner, outer } = stormWake(actor, step({ freeOf: ['action'] }));
		const pool = giveCharge(actor, inner);

		const use = await outer.prepareUse();
		pool.current = 0;

		expect(await use?.finish()).toBeNull();
		expect(manaOf(actor)).toBe(5);
		expect(outer._createActivationCard).not.toHaveBeenCalled();
	});
});

describe('a free use from Use an Item for Free', () => {
	const target = (id: string) => ({ document: { uuid: `Token.${id}` }, actor: null });
	const REASON = { key: 'NIMBLE.rules.useItemFree.normalLine', data: { feature: 'Swiftshift' } };

	/** A pool of the hero, as a Charge pool of the rule names it. */
	function swiftPool(actor: Hero, current = 1) {
		const pool = { current, max: 1 };
		const item = {
			id: 'swift',
			name: 'Swiftshift',
			type: 'feature',
			flags: { nimble: { chargePools: { swift: pool } } },
			rules: new Map([
				[
					'pool',
					{
						type: 'chargePool',
						disabled: false,
						id: 'swift',
						identifier: 'swift',
						label: 'Swift',
						scope: 'item',
						max: '1',
						initial: 'max',
						recoveries: [],
					},
				],
			]),
			update: vi.fn(async (changes: Record<string, unknown>) => {
				const pools = changes['flags.nimble.chargePools'] as Record<string, { current: number }>;
				pool.current = pools.swift.current;
			}),
		};
		actor.items.contents.push(item);
		return pool;
	}

	/** A Use an Item for Free rule of the hero that makes the normal use of Fire Bolt free. */
	function asNormalRule(actor: Hero, free: Record<string, unknown> | null) {
		actor.rules.push({
			type: 'useItemFree',
			freeNormalUse: (item: { system?: { identifier?: string } }) =>
				free && item.system?.identifier === 'fire-bolt' ? free : null,
		});
	}

	it('from a button keeps the targets, spends no action, and its window says why it is free', async () => {
		const { combatant, prepare } = fighter({ actions: 1 });
		globals.game.user.targets = new Set([target('wolf')]);

		const card = await (
			await prepare({ free: { of: ['mana'], reason: REASON, aimed: true, upcast: true } })
		)?.finish();

		expect(confirm()).not.toHaveBeenCalled();
		expect(dialog.opened[0]).toMatchObject({ attackNote: 'For free (Swiftshift)' });
		expect(card?.system.targets).toEqual(['Token.wolf']);
		expect(combatant.system.actions.base.current).toBe(1);
	});

	it('spends 1 charge of its pool when it is used, and none when the window is closed', async () => {
		const { actor, prepare } = fighter();
		const pool = swiftPool(actor);
		const free = { of: ['mana'], reason: REASON, chargePool: 'swift' };

		dialog.results = [null];
		expect(await prepare({ free })).toBeNull();
		expect(pool.current).toBe(1);

		expect(await (await prepare({ free }))?.finish()).not.toBeNull();
		expect(pool.current).toBe(0);
	});

	it('of two open cards, only the first uses the last charge; the second spends nothing', async () => {
		const { actor, combatant, item, prepare } = fighter();
		const pool = swiftPool(actor);
		const free = { of: ['mana'], reason: REASON, chargePool: 'swift' };

		const first = await prepare({ free });
		const second = await prepare({ free });
		await first?.finish();

		expect(await second?.finish()).toBeNull();
		expect(pool.current).toBe(0);
		expect(item._createActivationCard).toHaveBeenCalledTimes(1);
		expect(combatant.system.actions.base.current).toBe(3);
		expect(notices()).toEqual(['No Swift charges left']);
	});

	it('that a trigger made, with no aim, has no targets and no note in its window', async () => {
		const { prepare } = fighter();
		globals.game.user.targets = new Set([target('wolf')]);

		const card = await (
			await prepare({ free: { of: ['mana'], reason: REASON, upcast: true } })
		)?.finish();

		expect(dialog.opened[0]?.attackNote).toBeUndefined();
		expect(card?.system.targets).toEqual([]);
	});

	it('gives the charge back when the use makes no card', async () => {
		const { actor, item, prepare } = fighter();
		const pool = swiftPool(actor);
		item._createActivationCard.mockRejectedValue(new Error('no card'));

		const use = await prepare({ free: { of: ['mana'], reason: REASON, chargePool: 'swift' } });

		await expect(use?.finish()).rejects.toThrow('no card');
		expect(pool.current).toBe(1);
	});

	describe('of a spell the player chose', () => {
		const SPELL_REASON = {
			key: 'NIMBLE.rules.useItemFree.cardLine',
			data: { feature: 'Archdruid' },
		};

		function archdruid({ unlocked = 5 } = {}) {
			const { actor, item, prepare, combatant } = fighter();
			actor.system.resources.highestUnlockedSpellTier = unlocked;
			item.system.scaling = { mode: 'upcast', deltas: [] };
			const free = {
				of: ['mana'],
				reason: SPELL_REASON,
				aimed: true,
				upcast: true,
				highestTier: 4,
			};
			return { actor, item, combatant, free, prepare };
		}

		it('costs no mana at its tier and at each upcast up to the highest tier', async () => {
			const { actor, free, prepare } = archdruid();
			dialog.result = { rollMode: 0, upcast: { manaToSpend: 4 } };

			const card = await (await prepare({ free }))?.finish();

			expect(card).not.toBeNull();
			expect(manaOf(actor)).toBe(5);
			expect(dialog.opened[0]).toMatchObject({ highestTier: 4 });
		});

		it('cannot be upcast above the highest tier: the use stops and spends nothing', async () => {
			const { actor, combatant, free, prepare } = archdruid();
			dialog.result = { rollMode: 0, upcast: { manaToSpend: 5 } };

			expect(await prepare({ free })).toBeNull();

			expect(manaOf(actor)).toBe(5);
			expect(combatant.system.actions.base.current).toBe(3);
			expect(notices()).toEqual([
				'This free use can upcast the spell up to Tier 4, and no higher.',
			]);
		});

		it('still keeps the tier the hero has unlocked when it is lower', async () => {
			const { free, prepare } = archdruid({ unlocked: 3 });
			dialog.result = { rollMode: 0, upcast: { manaToSpend: 4 } };

			expect(await prepare({ free })).toBeNull();
		});

		it('keeps the roll mode of the attack after an attack this turn: Rushed Attack does not replace it', async () => {
			const { combatant, free, prepare } = archdruid();
			combatant.attacks.count = 1;

			await prepare({ free: { ...free, rollMode: 1 } });
			await prepare({ free: { ...free, rollMode: 0 } });

			expect(dialog.opened.map((data) => data.rollMode)).toEqual([1, 0]);
		});

		it('opens its window with the roll mode that the free use starts with', async () => {
			const { free, prepare } = archdruid();

			await prepare({ free: { ...free, rollMode: -1 } });

			expect(dialog.opened[0]).toMatchObject({ rollMode: -1 });
		});
	});

	describe('as normal', () => {
		it('makes the normal use free while the rule says so, and spends its charge', async () => {
			const { actor, combatant, prepare } = fighter({ actions: 1 });
			const pool = swiftPool(actor);
			asNormalRule(actor, {
				of: ['mana'],
				reason: REASON,
				upcast: true,
				aimed: true,
				chargePool: 'swift',
			});

			await (await prepare())?.finish();

			expect(confirm()).not.toHaveBeenCalled();
			expect(dialog.opened[0]).toMatchObject({ attackNote: 'For free (Swiftshift)' });
			expect(combatant.system.actions.base.current).toBe(1);
			expect(manaOf(actor)).toBe(5);
			expect(pool.current).toBe(0);
		});

		it('pays as normal when no rule makes it free', async () => {
			const { actor, combatant, prepare } = fighter();
			asNormalRule(actor, null);

			await (await prepare())?.finish();

			expect(dialog.opened[0]?.attackNote).toBeUndefined();
			expect(combatant.system.actions.base.current).toBe(1);
			expect(manaOf(actor)).toBe(3);
		});

		it('gives no temp HP when the rule says so', async () => {
			const { actor, item, prepare } = fighter();
			const shift = { id: 'shift', type: 'applyEffect', effectId: 'form', recipient: 'self' };
			item.system.activation.effects = [
				{
					id: 'temp',
					type: 'healing',
					healingType: 'tempHealing',
					formula: '5',
					recipient: 'self',
				},
				{ ...shift, tempHealingNodeId: 'temp' },
			];
			asNormalRule(actor, { of: ['mana'], reason: REASON, upcast: true, noTempHp: true });

			await (await prepare())?.finish();

			const card = item._createActivationCard.mock.calls[0][0];
			expect(card.system.activation.effects).toEqual([
				expect.objectContaining({ ...shift, tempHealingNodeId: null }),
			]);
		});
	});
});
