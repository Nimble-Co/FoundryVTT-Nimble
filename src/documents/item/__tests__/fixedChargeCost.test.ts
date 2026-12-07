import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Predicate } from '../../../etc/Predicate.js';
import { testDependencies } from '../../../managers/ItemActivationManager.js';
import { AttackOutcomeRule } from '../../../models/rules/attackOutcome.js';
import { UseOptionRule } from '../../../models/rules/useOption.js';
import { populateChargePoolTags } from '../../../utils/chargePool/chargePoolTags.js';
import { giveItemUseRecovery } from '../../../utils/chargePool/giveItemUseRecovery.js';
import { NimbleObjectItem } from '../object.js';

type Globals = Record<string, any>;
const globals = globalThis as Globals;

const POOL = 'actor:oath';

function oathPool(max: number, recoveries: unknown[] = []) {
	return {
		id: 'oath-item',
		name: 'Oath',
		type: 'feature',
		flags: {},
		system: {},
		rules: new Map([
			[
				'pool',
				{
					type: 'chargePool',
					disabled: false,
					id: 'pool',
					identifier: 'oath',
					label: 'Oath',
					scope: 'actor',
					max: String(max),
					initial: 'max',
					recoveries,
				},
			],
		]),
	};
}

function hero({
	uses,
	max = uses,
	recoveries = [],
}: {
	uses: number;
	max?: number;
	recoveries?: unknown[];
}) {
	const actor = {
		id: 'oathsworn',
		uuid: 'Actor.oathsworn',
		name: 'Oathsworn',
		type: 'character',
		token: null,
		flags: {
			nimble: {
				chargePools: { [POOL]: { identifier: 'oath', current: uses, max, seeded: true } },
			},
		},
		rules: [] as unknown[],
		statuses: new Set<string>(),
		effects: [],
		items: { contents: [oathPool(max, recoveries)] as unknown[], get: () => undefined },
		system: {
			resources: { mana: { current: 7, max: 10 }, highestUnlockedSpellTier: 3 },
			attributes: { hp: { value: 20, max: 20, temp: 0 }, wounds: { value: 0, max: 6 } },
		},
		getRollData: () => ({ resources: { highestUnlockedSpellTier: 3 } }),
		getDomain: () => new Set<string>(),
		getActiveTokens: () => [],
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				foundry.utils.setProperty(actor, path, value);
			}
		}),
	};
	return actor;
}

type Hero = ReturnType<typeof hero>;

const oathUses = (actor: Hero) => actor.flags.nimble.chargePools[POOL].current;

/** Smite: a melee weapon attack that costs 1 Oath charge by itself. */
function smite(actor: Hero) {
	return Object.assign(Object.create(NimbleObjectItem.prototype), {
		id: 'smite',
		uuid: 'Actor.oathsworn.Item.smite',
		name: 'Smite',
		img: 'icon.webp',
		permission: 3,
		tags: new Set<string>(),
		actor,
		isEmbedded: true,
		type: 'object',
		rules: new Map([
			[
				'cost',
				{
					type: 'chargeConsumer',
					disabled: false,
					id: 'cost',
					poolIdentifier: 'oath',
					poolScope: 'actor',
					cost: '1',
				},
			],
		]),
		system: {
			objectType: 'weapon',
			equipped: true,
			properties: { selected: [] },
			activation: {
				targets: { attackType: 'reach', count: 1 },
				effects: [
					{
						id: 'dmg',
						type: 'damage',
						damageType: 'slashing',
						formula: '1d8',
						canCrit: true,
						canMiss: true,
						parentNode: null,
						parentContext: null,
					},
				],
			},
		},
		getDomain: () => new Set<string>(),
		_createActivationCard: vi.fn(async () => null),
		prepareChatCardData: vi.fn(async () => ({})),
	});
}

/** An option that spends one Oath use and 1 mana for a pick. */
function giveOathOption(actor: Hero) {
	const item = {
		name: 'Zealot',
		uuid: 'Actor.oathsworn.Item.zealot',
		actor,
		getDomain: () => new Set(),
	};
	const rule = new UseOptionRule({ type: 'useOption' } as never, { strict: false });
	Object.assign(rule, {
		id: 'zealot',
		type: 'useOption',
		disabled: false,
		label: '',
		target: 'meleeWeapon',
		tieredOnly: false,
		singleTargetOnly: false,
		schools: [],
		spells: [],
		kind: 'mana',
		spendMode: 'variable',
		amount: '',
		min: '0',
		max: '3',
		beyond: 'notAllowed',
		chargePoolIdentifier: 'oath',
		actionDelta: 0,
		actionMinimum: 0,
		picks: [{ name: 'Condemning Strike', damage: '5', damageType: 'radiant', lowerArmorSteps: 0 }],
	});
	Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
	Object.defineProperty(rule, 'predicate', {
		get: () => ({ size: 0, test: () => true }),
		configurable: true,
	});
	actor.rules.push(rule);
	return rule;
}

const dialog = { result: { rollMode: 0 } as Record<string, unknown> | null };

function FakeActivationDialog() {
	return { render: async () => undefined, promise: Promise.resolve(dialog.result) };
}

class FakeDamageRoll {
	static made: FakeDamageRoll[] = [];

	formula: string;
	options: Record<string, unknown>;

	constructor(formula: string, _data: unknown, options: Record<string, unknown> = {}) {
		this.formula = formula;
		this.options = options;
		FakeDamageRoll.made.push(this);
	}

	async evaluate() {
		return this;
	}

	toJSON() {
		return { class: 'DamageRoll', formula: this.formula, total: 6 };
	}
}

const errors = () => vi.mocked(ui.notifications!.error).mock.calls.map(([text]) => text);

let saved: Record<string, unknown>;

beforeEach(() => {
	saved = {
		settings: globals.game.settings,
		ItemActivationConfigDialog: testDependencies.ItemActivationConfigDialog,
		DamageRoll: testDependencies.DamageRoll,
	};
	dialog.result = { rollMode: 0 };
	FakeDamageRoll.made = [];
	testDependencies.ItemActivationConfigDialog = FakeActivationDialog as never;
	testDependencies.DamageRoll = FakeDamageRoll as never;
	globals.game.settings = {
		get: (_scope: string, key: string) => key === 'automation.resourceSpending',
	};
	(Hooks.call as ReturnType<typeof vi.fn>).mockReturnValue(true);
	globals.ChatMessage.getSpeaker = vi.fn(() => ({}));
	globals.CONST.CHAT_MESSAGE_STYLES = { OTHER: 0 };
	globals.CONFIG.sounds = { dice: 'dice' };
	vi.mocked(ui.notifications!.error).mockClear();
	vi.stubGlobal('fromUuidSync', () => null);
});

afterEach(() => {
	globals.game.settings = saved.settings;
	testDependencies.ItemActivationConfigDialog = saved.ItemActivationConfigDialog as never;
	testDependencies.DamageRoll = saved.DamageRoll as never;
	vi.unstubAllGlobals();
});

describe('the fixed charge cost of a use', () => {
	it('is paid before the card, and the card shows the spend', async () => {
		const actor = hero({ uses: 2 });
		const item = smite(actor);
		let usesWhenCardPosts: number | null = null;
		item._createActivationCard.mockImplementation(async () => {
			usesWhenCardPosts = oathUses(actor);
			return null;
		});

		await item.activate();

		expect(usesWhenCardPosts).toBe(1);
		const card = item._createActivationCard.mock.calls[0]?.[0] as {
			flags: { nimble: { chargeConsumption?: unknown[] } };
		};
		expect(card.flags.nimble.chargeConsumption).toEqual([
			expect.objectContaining({ poolId: POOL, previousValue: 2, currentValue: 1, change: -1 }),
		]);
	});

	it('is on the card after the charges picked in the roll window', async () => {
		const actor = hero({ uses: 3 });
		const item = smite(actor);
		dialog.result = { rollMode: 0, consumedChargePools: [{ poolId: POOL, count: 1 }] };

		await item.activate({ fastForward: false });

		expect(oathUses(actor)).toBe(1);
		const card = item._createActivationCard.mock.calls[0]?.[0] as {
			flags: { nimble: { chargeConsumption?: unknown[] } };
		};
		expect(card.flags.nimble.chargeConsumption).toEqual([
			expect.objectContaining({ poolId: POOL, previousValue: 2, currentValue: 1, change: -1 }),
			expect.objectContaining({ poolId: POOL, previousValue: 3, currentValue: 2, change: -1 }),
		]);
	});

	it('leaves the pool tags at the count before the payment until the card is out', async () => {
		const actor = hero({ uses: 1 });
		const item = smite(actor);
		const tagsNow = () => {
			const tags = new Set<string>();
			populateChargePoolTags(actor as never, tags);
			return [...tags].filter((tag) => tag.startsWith('self:oathChargePool'));
		};
		let tagsAtCard: string[] = [];
		item._createActivationCard.mockImplementation(async () => {
			tagsAtCard = tagsNow();
			return null;
		});

		await item.activate();

		expect(tagsAtCard).toEqual(['self:oathChargePool:1']);
		expect(tagsNow()).toEqual(['self:oathChargePool:0']);
	});

	it('reads the pool tags again when a card that fails gives the charge back', async () => {
		const actor = hero({ uses: 1 });
		const item = smite(actor);
		item._createActivationCard.mockRejectedValue(new Error('card failed'));

		await expect(item.activate()).rejects.toThrow('card failed');

		const tags = new Set<string>();
		populateChargePoolTags(actor as never, tags);
		expect([...tags].filter((tag) => tag.startsWith('self:oathChargePool'))).toEqual([
			'self:oathChargePool:1',
		]);
	});

	it('refuses the use before the card when the pool cannot pay it with the other costs of the use', async () => {
		const actor = hero({ uses: 1 });
		const option = giveOathOption(actor);
		const item = smite(actor);
		dialog.result = { rollMode: 0, useOptions: [{ key: option.key, picks: { 0: 1 } }] };

		await item.activate();

		expect(item._createActivationCard).not.toHaveBeenCalled();
		expect(oathUses(actor)).toBe(1);
		expect(actor.system.resources.mana.current).toBe(7);
		expect(errors()).toEqual([expect.stringContaining('Smite')]);
	});

	it('is given back when the card fails', async () => {
		const actor = hero({ uses: 2 });
		const item = smite(actor);
		item._createActivationCard.mockRejectedValue(new Error('card failed'));

		await expect(item.activate()).rejects.toThrow('card failed');

		expect(oathUses(actor)).toBe(2);
	});

	it('is not spent on a use with no charge that the cost allows', async () => {
		const actor = hero({ uses: 0, max: 2 });
		const item = smite(actor);
		item.rules.get('cost').allowFree = true;
		dialog.result = { rollMode: 0, freeUse: true };

		await item.activate();

		expect(item._createActivationCard).toHaveBeenCalledTimes(1);
		expect(oathUses(actor)).toBe(0);
	});

	it('is not spent on a use that a rule gives free of its uses', async () => {
		const actor = hero({ uses: 0, max: 2 });
		const item = smite(actor);

		await item.activate({ free: { of: ['uses'], reason: { key: 'Free' } } as never });

		expect(item._createActivationCard).toHaveBeenCalledTimes(1);
		expect(oathUses(actor)).toBe(0);
	});

	it('waits for the dice of an item whose use only opens the dice picker', async () => {
		const actor = hero({ uses: 2 });
		const item = smite(actor);
		item.system.activation.effects = [];
		item.rules.set('dice', { type: 'diceConsumer', providesSpendFlow: () => true });

		await item.activate();

		expect(item._createActivationCard).toHaveBeenCalledTimes(1);
		expect(oathUses(actor)).toBe(2);
	});

	it('gives back no pool use that Resource Spending off never took, when the card fails', async () => {
		globals.game.settings = { get: () => false };
		const actor = hero({ uses: 0, max: 2 });
		const option = giveOathOption(actor);
		const item = smite(actor);
		item.rules.clear();
		dialog.result = { rollMode: 0, useOptions: [{ key: option.key, picks: { 0: 1 } }] };
		item._createActivationCard.mockRejectedValue(new Error('card failed'));

		await expect(item.activate()).rejects.toThrow('card failed');

		expect(oathUses(actor)).toBe(0);
	});

	it('is not spent with Resource Spending off', async () => {
		globals.game.settings = { get: () => false };
		const actor = hero({ uses: 0, max: 2 });
		const item = smite(actor);

		await item.activate();

		expect(item._createActivationCard).toHaveBeenCalledTimes(1);
		expect(oathUses(actor)).toBe(0);
	});
});

describe('the recoveries of a use', () => {
	/** A card that keeps its flags, as the chat message does. */
	function postedCard(item: ReturnType<typeof smite>) {
		const card = {
			flags: {} as Record<string, any>,
			update: vi.fn(async (changes: Record<string, unknown>) => {
				for (const [path, value] of Object.entries(changes)) {
					foundry.utils.setProperty(card, path, value);
				}
			}),
		};
		item._createActivationCard.mockImplementation(async (data: { flags: object }) => {
			card.flags = structuredClone(data.flags);
			return card;
		});
		return card;
	}

	it('are given after the card, on the line of the spend from the same pool', async () => {
		const actor = hero({
			uses: 1,
			max: 2,
			recoveries: [{ trigger: 'onHit', mode: 'add', value: '1' }],
		});
		const item = smite(actor);
		const card = postedCard(item);

		await item.activate();

		expect(oathUses(actor)).toBe(1);
		expect(card.flags.nimble.chargeConsumption).toEqual([
			expect.objectContaining({
				poolId: POOL,
				previousValue: 1,
				currentValue: 0,
				change: -1,
				recovery: { trigger: 'onHit', previousValue: 0, newValue: 1 },
			}),
		]);
		expect(card.flags.nimble.chargeRecoveryGiven).toEqual([
			{ poolId: POOL, trigger: 'onHit', change: 1 },
		]);
	});

	it('leave out a recovery that is not given when the use spent from the pool', async () => {
		const actor = hero({
			uses: 1,
			max: 2,
			recoveries: [{ trigger: 'onHit', mode: 'add', value: '1', notWhenSpent: true }],
		});
		const item = smite(actor);
		postedCard(item);

		await item.activate();

		expect(oathUses(actor)).toBe(0);
	});

	it('are not given with Resource Spending off', async () => {
		globals.game.settings = { get: () => false };
		const actor = hero({
			uses: 1,
			max: 2,
			recoveries: [{ trigger: 'onHit', mode: 'add', value: '1' }],
		});
		const item = smite(actor);
		postedCard(item);

		await item.activate();

		expect(oathUses(actor)).toBe(1);
	});

	it('count a crit that a reroll discarded when its rule keeps the crit triggers', async () => {
		const actor = hero({
			uses: 0,
			max: 2,
			recoveries: [{ trigger: 'onCriticalHit', mode: 'add', value: '1' }],
		});

		await giveItemUseRecovery(
			smite(actor),
			null,
			{ isCritical: false, isMiss: true, discardedCritTriggers: true },
			[],
		);

		expect(oathUses(actor)).toBe(1);
	});

	it('read the delivery of the activation the use was made with, not of the item', async () => {
		const actor = hero({ uses: 0, max: 2 });
		const card = { flags: {}, update: vi.fn(async () => undefined) };

		await giveItemUseRecovery(
			smite(actor),
			card,
			{ activation: { targets: { attackType: 'range' } } as never },
			[],
		);

		expect(card.update).toHaveBeenCalledWith({
			'flags.nimble.chargeRecoveryDomain': ['attack:ranged'],
		});
	});
});

describe('an Attack Outcome rule that spends from the pool of the fixed cost', () => {
	/** Sure Crit: the attacks of the hero always crit, for 1 Oath charge. */
	function giveSureCrit(actor: Hero, item: ReturnType<typeof smite>) {
		const rule = new AttackOutcomeRule({ type: 'attackOutcome' } as never, { strict: false });
		Object.assign(rule, {
			type: 'attackOutcome',
			id: 'sure-crit',
			disabled: false,
			label: 'Sure Crit',
			side: 'yourAttacks',
			cannotMiss: false,
			critRange: 0,
			forceCrit: 'always',
			anyDieCrits: false,
			attackDelivery: 'any',
			attackSource: 'any',
			thisItemOnly: false,
			exceptItemIdentifier: '',
			otherCreature: new Predicate({}),
			chargePoolIdentifier: 'oath',
			predicate: new Predicate({}),
		});
		Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
		actor.rules.push(rule);
	}

	beforeEach(() => {
		globals.game.settings = {
			get: (_scope: string, key: string) =>
				key === 'automation.resourceSpending' || key === 'automation.applyRuleEffects',
		};
	});

	it('does not fire when the only charge left pays the fixed cost of the use', async () => {
		const actor = hero({ uses: 1 });
		const item = smite(actor);
		giveSureCrit(actor, item);

		await item.activate();

		expect(item._createActivationCard).toHaveBeenCalledTimes(1);
		expect(oathUses(actor)).toBe(0);
		expect(FakeDamageRoll.made.map((roll) => roll.options.forcedCrit)).toEqual([undefined]);
	});

	it('fires and spends its own charge when the pool holds both', async () => {
		const actor = hero({ uses: 2 });
		const item = smite(actor);
		giveSureCrit(actor, item);

		await item.activate();

		expect(oathUses(actor)).toBe(0);
		expect(FakeDamageRoll.made.map((roll) => roll.options.forcedCrit)).toEqual(['always']);
	});
});
