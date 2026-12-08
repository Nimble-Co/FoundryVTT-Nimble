import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Predicate } from '../../../etc/Predicate.js';
import { testDependencies } from '../../../managers/ItemActivationManager.js';
import { AttackOutcomeRule } from '../../../models/rules/attackOutcome.js';
import { UNDO_APPLICATION_OPTION } from '../../../utils/actor/effectStacks.js';
import * as chargePoolRecover from '../../../utils/chargePool/chargePoolRecover.js';
import * as chargePoolSync from '../../../utils/chargePool/chargePoolSync.js';
import * as ruleChargeGate from '../../../utils/chargePool/ruleChargeGate.js';
import * as dicePoolRefill from '../../../utils/dicePool/dicePoolRefill.js';
import * as dicePoolSync from '../../../utils/dicePool/dicePoolSync.js';
import { NimbleFeatureItem } from '../feature.js';

type Globals = Record<string, any>;
const globals = globalThis as Globals;

/** The charge pools of the hero, kept here in place of the actor's flags. */
const chargePools = new Map<string, { current: number; max: number }>();

function hero() {
	const actor = {
		id: 'hero',
		uuid: 'Actor.hero',
		name: 'Hero',
		type: 'character',
		token: null,
		flags: { nimble: { dicePools: {} as Record<string, { faces: number[] }> } },
		rules: [],
		statuses: new Set<string>(),
		effects: [],
		items: { contents: [] as unknown[], get: () => undefined },
		system: { attributes: { hp: { value: 20, max: 20, temp: 0 }, wounds: { value: 0, max: 6 } } },
		getRollData: () => ({}),
		getDomain: () => new Set<string>(),
		getActiveTokens: () => [],
		getFlag: () => undefined,
		update: vi.fn(async () => undefined),
	};
	return actor;
}

type Hero = ReturnType<typeof hero>;

function feature(actor: Hero) {
	return Object.assign(Object.create(NimbleFeatureItem.prototype), {
		id: 'ki-strike',
		uuid: 'Actor.hero.Item.ki-strike',
		name: 'Ki Strike',
		img: 'icon.webp',
		permission: 3,
		tags: new Set<string>(),
		actor,
		isEmbedded: true,
		type: 'feature',
		rules: new Map(),
		// A roll opens the roll window.
		system: {
			activation: {
				effects: [
					{
						id: 'heal',
						type: 'healing',
						healingType: 'healing',
						formula: '2',
						parentNode: null,
						parentContext: null,
					},
				],
			},
			description: '',
			class: '',
		},
		getDomain: () => new Set<string>(),
		_createActivationCard: vi.fn(async () => null),
		prepareChatCardData: vi.fn(async () => ({})),
	});
}

/** A feature that attacks in reach. */
function strike(actor: Hero) {
	const item = feature(actor);
	item.system.activation = {
		targets: { attackType: 'reach' },
		effects: [
			{
				id: 'strikeDmg',
				type: 'damage',
				damageType: 'bludgeoning',
				formula: '1d8',
				canCrit: true,
				canMiss: true,
				parentNode: null,
				parentContext: null,
			},
		],
	};
	return item;
}

class FakeDamageRoll {
	formula: string;
	options: Record<string, unknown>;
	primaryDie = { faces: 8 };

	constructor(formula: string, _data: unknown, options: Record<string, unknown> = {}) {
		this.formula = formula;
		this.options = options;
	}

	async evaluate() {
		return this;
	}

	toJSON() {
		return { class: 'DamageRoll', formula: this.formula, total: 6, options: this.options };
	}
}

interface StoredEffect {
	id: string;
	name: string;
	origin: null;
	system: { rules: Record<string, unknown>[] };
	flags: Record<string, unknown>;
	toObject(): Record<string, unknown>;
}

function storedEffect(data: Omit<StoredEffect, 'toObject'>): StoredEffect {
	return { ...data, toObject: () => structuredClone({ _id: data.id, ...data }) };
}

/** A target that holds a Held Change for the next attack on it, as Create an Opening makes. */
function targetWithOpening() {
	const target = {
		uuid: 'Actor.ogre',
		isOwner: true,
		effects: [
			storedEffect({
				id: 'opening',
				name: 'Create an Opening',
				origin: null,
				system: {
					rules: [
						{
							id: 'opening-rule',
							type: 'heldRoll',
							usedUp: true,
							heldKind: 'primaryDie',
							value: 1,
							whichRoll: 'attacksOnHolder',
						},
					],
				},
				flags: {},
			}),
		],
		getFlag: () => undefined,
		deleteEmbeddedDocuments: vi.fn(async (_type: string, ids: string[]) => {
			target.effects = target.effects.filter((effect) => !ids.includes(effect.id));
			return [];
		}),
		createEmbeddedDocuments: vi.fn(async (_type: string, data: Record<string, unknown>[]) => {
			for (const source of data) {
				const { _id, ...rest } = source as { _id: string } & Omit<StoredEffect, 'id' | 'toObject'>;
				target.effects.push(storedEffect({ id: _id, ...rest }));
			}
			return [];
		}),
	};
	globals.game.user.targets = [{ actor: target, document: { uuid: 'Token.ogre' } }];
	vi.stubGlobal('fromUuidSync', (uuid: string) => (uuid === target.uuid ? target : null));
	vi.stubGlobal('canvas', { tokens: { placeables: [] }, scene: { tokens: [] } });
	return target;
}

const dialog = { result: { rollMode: 0 } as Record<string, unknown> | null };

function FakeActivationDialog() {
	return { render: async () => undefined, promise: Promise.resolve(dialog.result) };
}

let saved: Record<string, unknown>;

beforeEach(() => {
	saved = {
		settings: globals.game.settings,
		ItemActivationConfigDialog: testDependencies.ItemActivationConfigDialog,
		DamageRoll: testDependencies.DamageRoll,
		targets: globals.game.user.targets,
		createMessage: globals.ChatMessage.create,
	};
	dialog.result = { rollMode: 0 };
	testDependencies.ItemActivationConfigDialog = FakeActivationDialog as never;
	testDependencies.DamageRoll = FakeDamageRoll as never;
	globals.game.settings = {
		get: (_scope: string, key: string) =>
			key === 'automation.resourceSpending' || key === 'automation.applyRuleEffects',
	};
	(Hooks.call as ReturnType<typeof vi.fn>).mockReturnValue(true);
	globals.ChatMessage.getSpeaker = vi.fn(() => ({}));
	globals.CONST.CHAT_MESSAGE_STYLES = { OTHER: 0 };
	globals.CONFIG.sounds = { dice: 'dice' };

	chargePools.clear();
	vi.spyOn(chargePoolSync, 'chargePoolById').mockImplementation((_actor, id) => {
		const pool = chargePools.get(id);
		return (pool ? { id, label: id, ...pool } : null) as ReturnType<
			typeof chargePoolSync.chargePoolById
		>;
	});
	vi.spyOn(chargePoolRecover, 'adjustPool').mockImplementation(async (_actor, id, mode, value) => {
		const pool = chargePools.get(id);
		if (!pool) return false;
		const next = mode === 'set' ? value : pool.current + value;
		pool.current = Math.max(0, Math.min(pool.max, next));
		return true;
	});
	vi.spyOn(ruleChargeGate, 'hasRuleCharge').mockImplementation(
		(_actor, id, amount = 1) => !id || (chargePools.get(id)?.current ?? 0) >= amount,
	);
	vi.spyOn(ruleChargeGate, 'spendRuleCharge').mockImplementation(async (_actor, id, amount = 1) => {
		const pool = chargePools.get(id);
		if (!pool || pool.current < amount) return false;
		pool.current -= amount;
		return true;
	});
	vi.spyOn(ruleChargeGate, 'refundRuleCharge').mockImplementation(async (_actor, id, amount) => {
		const pool = chargePools.get(id);
		if (!pool) return false;
		pool.current = Math.min(pool.max, pool.current + amount);
		return true;
	});
	vi.spyOn(dicePoolSync, 'dicePoolById').mockImplementation((actor, id) => {
		const pool = (actor as unknown as Hero).flags.nimble.dicePools[id];
		return (pool ? { id, ...pool } : null) as ReturnType<typeof dicePoolSync.dicePoolById>;
	});
	vi.spyOn(dicePoolRefill, 'setPoolFaces').mockImplementation(async (actor, id, faces) => {
		const pools = (actor as unknown as Hero).flags.nimble.dicePools;
		if (!pools[id]) return false;
		pools[id] = { faces: [...(faces ?? [])] };
		return true;
	});
});

afterEach(() => {
	globals.game.settings = saved.settings;
	testDependencies.ItemActivationConfigDialog = saved.ItemActivationConfigDialog as never;
	testDependencies.DamageRoll = saved.DamageRoll as never;
	globals.game.user.targets = saved.targets;
	globals.ChatMessage.create = saved.createMessage;
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('a use whose card fails after the use is paid', () => {
	it('spends the picked charges when the card posts', async () => {
		chargePools.set('focus', { current: 5, max: 5 });
		dialog.result = { rollMode: 0, consumedChargePools: [{ poolId: 'focus', count: 2 }] };
		const item = feature(hero());

		await item.activate();

		expect(chargePools.get('focus')?.current).toBe(3);
	});

	it('gives back the charges the player picked in the roll window', async () => {
		chargePools.set('focus', { current: 5, max: 5 });
		dialog.result = { rollMode: 0, consumedChargePools: [{ poolId: 'focus', count: 2 }] };
		const actor = hero();
		const item = feature(actor);
		const failure = new Error('card failed');
		item._createActivationCard.mockRejectedValue(failure);

		await expect(item.activate()).rejects.toBe(failure);

		expect(chargePools.get('focus')?.current).toBe(5);
	});

	it('gives back the pool dice the player spent in the roll window', async () => {
		dialog.result = { rollMode: 0, consumedPoolDice: [{ poolId: 'actor:fury', faceIndex: 1 }] };
		const actor = hero();
		actor.flags.nimble.dicePools['actor:fury'] = { faces: [3, 5, 6] };
		const item = feature(actor);
		item._createActivationCard.mockRejectedValue(new Error('card failed'));

		await expect(item.activate()).rejects.toThrow('card failed');

		expect(actor.flags.nimble.dicePools['actor:fury'].faces).toEqual([3, 5, 6]);
	});

	it('spends the Held Change the attack used when the card posts', async () => {
		const target = targetWithOpening();
		const item = strike(hero());

		await item.activate();

		expect(target.effects.map((effect) => effect.id)).toEqual([]);
	});

	it('puts back the Held Change the attack used', async () => {
		const target = targetWithOpening();
		const item = strike(hero());
		item._createActivationCard.mockRejectedValue(new Error('card failed'));

		await expect(item.activate()).rejects.toThrow('card failed');

		expect(target.effects.map((effect) => [effect.id, effect.name])).toEqual([
			['opening', 'Create an Opening'],
		]);
	});

	function withPoolNode(item: ReturnType<typeof feature>, node: Record<string, unknown>) {
		item.system.activation.effects.push({
			id: 'poolNode',
			type: 'pool',
			value: 2,
			predicate: {},
			parentNode: null,
			parentContext: null,
			...node,
		});
		return item;
	}

	it('takes back the charges that a pool effect added', async () => {
		chargePools.set('focus', { current: 1, max: 5 });
		const item = withPoolNode(feature(hero()), {
			poolType: 'charge',
			action: 'fillCount',
			poolIdentifier: 'focus',
		});
		item._createActivationCard.mockRejectedValue(new Error('card failed'));

		await expect(item.activate()).rejects.toThrow('card failed');

		expect(chargePools.get('focus')?.current).toBe(1);
	});

	it('puts back the dice that a pool effect cleared', async () => {
		const actor = hero();
		actor.flags.nimble.dicePools['actor:fury'] = { faces: [2, 4] };
		const item = withPoolNode(feature(actor), {
			poolType: 'dice',
			action: 'clear',
			poolIdentifier: 'actor:fury',
		});
		item._createActivationCard.mockRejectedValue(new Error('card failed'));

		await expect(item.activate()).rejects.toThrow('card failed');

		expect(actor.flags.nimble.dicePools['actor:fury'].faces).toEqual([2, 4]);
	});

	it('gives back the charge of an Attack Outcome rule that the attack used', async () => {
		chargePools.set('focus', { current: 2, max: 2 });
		targetWithOpening();
		const actor = hero();
		const item = strike(actor);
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
			chargePoolIdentifier: 'focus',
			predicate: new Predicate({}),
		});
		Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
		(actor.rules as unknown[]).push(rule);
		item._createActivationCard.mockRejectedValue(new Error('card failed'));

		await expect(item.activate()).rejects.toThrow('card failed');

		expect(ruleChargeGate.spendRuleCharge).toHaveBeenCalledWith(actor, 'focus', 1);
		expect(chargePools.get('focus')?.current).toBe(2);
	});

	describe('a cast with Concentration', () => {
		const createEffect = vi.fn();
		const deleteEffects = vi.fn();
		let savedStatusEffects: unknown;

		beforeEach(() => {
			vi.stubGlobal('ActiveEffect', {
				implementation: {
					fromStatusEffect: async () => {
						const source: Record<string, unknown> = { _id: 'focus-effect' };
						return {
							id: 'focus-effect',
							statuses: new Set<string>(),
							updateSource: (data: Record<string, unknown>) => Object.assign(source, data),
							toObject: () => ({ ...source }),
						};
					},
					create: createEffect.mockReset().mockImplementation(async (effect: object) => ({
						id: 'focus-effect',
						...effect,
					})),
					deleteDocuments: deleteEffects.mockReset().mockResolvedValue([]),
				},
			});
			savedStatusEffects = globals.CONFIG.statusEffects;
			globals.CONFIG.statusEffects = [{ id: 'concentration' }];
		});

		afterEach(() => {
			globals.CONFIG.statusEffects = savedStatusEffects;
		});

		/** A use that posts its card for real, so the cast puts Concentration on the caster. */
		function concentrationCast(actor: Hero) {
			const item = feature(actor);
			item.tags.add('property:concentration');
			delete item._createActivationCard;
			return item;
		}

		it('ends the Concentration that the cast started', async () => {
			const actor = hero();
			const item = concentrationCast(actor);
			globals.ChatMessage.create = vi.fn(async () => {
				throw new Error('card failed');
			});

			await expect(item.activate()).rejects.toThrow('card failed');

			expect(createEffect).toHaveBeenCalledTimes(1);
			expect(deleteEffects).toHaveBeenCalledWith(
				['focus-effect'],
				expect.objectContaining({ parent: actor, [UNDO_APPLICATION_OPTION]: true }),
			);
		});
	});
});
