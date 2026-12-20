import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CastCostPayer, SpellCostActorLike } from '#types/spellCost.d.ts';
import {
	applyOverdraftConsequence,
	castManaOf,
	createSpellCostResolver,
	exceedsUnlockedSpellTier,
	formatSpellCostLabel,
	grantPaidTier,
	highestCastTier,
	resolveEffectiveCastTier,
	resolvePinnedCastTier,
	resolveSpellCost,
	synthesizePinnedUpcast,
	withGrantManaCostChange,
} from '../spellCost.js';
import { spendCastCosts } from '../spendCastCosts.js';
import { spendSpellCost } from '../spendSpellCost.js';
import { validateSpellCost } from '../validateSpellCost.js';

function setResourceSpendingAutomation(enabled: boolean): void {
	(
		globalThis as unknown as { game: { settings?: { get: ReturnType<typeof vi.fn> } } }
	).game.settings = { get: vi.fn(() => enabled) };
}

type MockRule = Record<string, unknown>;

type MockItem = {
	id: string;
	name: string;
	type: string;
	system: Record<string, unknown>;
	rules: Map<string, MockRule>;
	flags: { nimble: { chargePools: Record<string, unknown> } };
	update: ReturnType<typeof vi.fn>;
};

function applyPoolPayload(
	existing: Record<string, unknown>,
	payload: unknown,
): Record<string, unknown> {
	if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return existing;
	const next = { ...existing };
	for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
		if (value instanceof foundry.data.operators.ForcedDeletion) {
			delete next[key];
			continue;
		}
		next[key] = value;
	}
	return next;
}

function createMockItem(source: {
	id: string;
	name: string;
	type?: string;
	system?: Record<string, unknown>;
	rules?: MockRule[];
	chargePools?: Record<string, unknown>;
}): MockItem {
	const flags = { nimble: { chargePools: source.chargePools ?? {} } };
	const item: MockItem = {
		id: source.id,
		name: source.name,
		type: source.type ?? 'feature',
		system: source.system ?? {},
		rules: new Map((source.rules ?? []).map((rule, index) => [String(index), rule])),
		flags,
		update: vi.fn(async (changes: Record<string, unknown>) => {
			const payload = changes['flags.nimble.chargePools'];
			flags.nimble.chargePools = applyPoolPayload(flags.nimble.chargePools, payload);
			return {};
		}),
	};
	return item;
}

type MockActor = {
	type: 'character';
	system: Record<string, unknown>;
	items: { contents: MockItem[]; get: (id: string) => MockItem | undefined };
	flags: { nimble: { chargePools: Record<string, unknown> } };
	getRollData: () => Record<string, unknown>;
	getFlag: (scope: string, key: string) => unknown;
	update: ReturnType<typeof vi.fn>;
	applyDamage: ReturnType<typeof vi.fn>;
};

function createMockActor(params: {
	items?: MockItem[];
	mana?: { current: number; max: number };
	hpMax?: number;
	unlockedTier?: number | null;
}): MockActor & CastCostPayer {
	const actor: MockActor = {
		type: 'character',
		system: {
			resources: {
				mana: params.mana ?? { current: 0, max: 0 },
				highestUnlockedSpellTier: params.unlockedTier ?? 0,
			},
			attributes: { hp: { max: params.hpMax ?? 0 } },
		},
		items: {
			contents: params.items ?? [],
			get: (id: string) => actor.items.contents.find((item) => item.id === id),
		},
		flags: { nimble: { chargePools: {} } },
		getRollData: () => ({}),
		getFlag: (scope: string, key: string) => {
			if (scope !== 'nimble' || key !== 'chargePools') return undefined;
			return actor.flags.nimble.chargePools;
		},
		update: vi.fn(async (changes: Record<string, unknown>) => {
			const payload = changes['flags.nimble.chargePools'];
			if (payload) {
				actor.flags.nimble.chargePools = applyPoolPayload(actor.flags.nimble.chargePools, payload);
			}
			return actor;
		}),
		applyDamage: vi.fn(async () => undefined),
	};
	return actor as unknown as MockActor & CastCostPayer;
}

function createSpell(tier: number) {
	return { system: { tier } };
}

function createPoolClass(options: {
	poolIdentifier?: string;
	amount?: string;
	overdraftConsequence?: string;
	castAtHighestTier?: boolean;
	poolMax?: string;
	poolCurrent?: number;
}): MockItem {
	const identifier = options.poolIdentifier ?? 'stolen-power';
	const item = createMockItem({
		id: 'class-1',
		name: 'Test Class',
		type: 'class',
		system: {
			spellcasting: {
				castAtHighestTier: options.castAtHighestTier ?? false,
				cost: {
					poolIdentifier: identifier,
					amount: options.amount ?? '1',
					overdraftConsequence: options.overdraftConsequence ?? '',
				},
			},
		},
		rules: [
			{
				type: 'chargePool',
				id: 'rule-1',
				identifier,
				label: 'Stolen Power',
				scope: 'item',
				max: options.poolMax ?? '3',
				initial: 'max',
				recoveries: [],
			},
		],
		chargePools:
			options.poolCurrent === undefined
				? {}
				: { [identifier]: { current: options.poolCurrent, max: 3 } },
	});
	return item;
}

beforeEach(() => {
	vi.clearAllMocks();
	setResourceSpendingAutomation(true);
});

afterEach(() => {
	(globalThis as unknown as { game: { settings?: unknown } }).game.settings = undefined;
});

describe('resolveSpellCost', () => {
	it('resolves a cantrip to no cost', () => {
		const actor = createMockActor({});
		expect(resolveSpellCost(actor, createSpell(0))).toEqual({ type: 'none' });
	});

	it('resolves tier in mana for a caster with no class cost declared', () => {
		const actor = createMockActor({ mana: { current: 5, max: 10 } });
		expect(resolveSpellCost(actor, createSpell(3))).toEqual({ type: 'mana', amount: 3 });
	});

	it('resolves no cost for a monster, which has no mana', () => {
		for (const type of ['npc', 'minion', 'soloMonster']) {
			const monster = createMockActor({});
			(monster as { type: string }).type = type;
			expect(resolveSpellCost(monster, createSpell(2))).toEqual({ type: 'none' });
		}
	});

	it('keeps the mana cost of a hero with no mana', () => {
		const hero = createMockActor({ mana: { current: 0, max: 0 } });
		expect(resolveSpellCost(hero, createSpell(2))).toEqual({ type: 'mana', amount: 2 });
	});

	it('charges the chosen cast tier in mana when one is supplied', () => {
		const actor = createMockActor({ mana: { current: 5, max: 10 } });
		expect(resolveSpellCost(actor, createSpell(2), { castTier: 4 })).toEqual({
			type: 'mana',
			amount: 4,
		});
	});

	it('resolves a class-declared pool cost instead of mana', () => {
		const actor = createMockActor({ items: [createPoolClass({})] });
		const cost = resolveSpellCost(actor, createSpell(3));
		expect(cost).toMatchObject({
			type: 'pool',
			poolIdentifier: 'stolen-power',
			amount: 1,
			overdraftConsequence: '',
		});
	});

	it('charges the same pool amount at every cast tier', () => {
		const actor = createMockActor({ items: [createPoolClass({})] });
		for (let castTier = 1; castTier <= 9; castTier += 1) {
			const cost = resolveSpellCost(actor, createSpell(1), { castTier });
			expect(cost).toMatchObject({ type: 'pool', amount: 1 });
		}
	});

	it('resolves the declared amount formula', () => {
		const actor = createMockActor({ items: [createPoolClass({ amount: '2' })] });
		expect(resolveSpellCost(actor, createSpell(1))).toMatchObject({ type: 'pool', amount: 2 });
	});

	it('carries the declared overdraft consequence', () => {
		const actor = createMockActor({
			items: [createPoolClass({ overdraftConsequence: 'halfMaxHpDamage' })],
		});
		expect(resolveSpellCost(actor, createSpell(1))).toMatchObject({
			overdraftConsequence: 'halfMaxHpDamage',
		});
	});

	it('labels the cost with the pool label', () => {
		const actor = createMockActor({ items: [createPoolClass({})] });
		expect(resolveSpellCost(actor, createSpell(1))).toMatchObject({ poolLabel: 'Stolen Power' });
	});
});

describe('createSpellCostResolver', () => {
	it('evaluates the cost formula once for a whole spell list', () => {
		const actor = createMockActor({ items: [createPoolClass({ amount: '1 + 1' })] });
		const getRollData = vi.fn(() => ({}));
		actor.getRollData = getRollData;

		createSpellCostResolver(actor)(createSpell(1));
		const callsForOneSpell = getRollData.mock.calls.length;

		getRollData.mockClear();
		const resolveCost = createSpellCostResolver(actor);
		const costs = [1, 2, 3].map((tier) => resolveCost(createSpell(tier)));

		expect(costs.map((cost) => cost.type)).toEqual(['pool', 'pool', 'pool']);
		expect(getRollData).toHaveBeenCalledTimes(callsForOneSpell);
	});

	it('resolves the same cost the one-shot resolver does', () => {
		const actor = createMockActor({ items: [createPoolClass({ amount: '2' })] });

		expect(createSpellCostResolver(actor)(createSpell(2))).toEqual(
			resolveSpellCost(actor, createSpell(2)),
		);
	});
});

describe('resolvePinnedCastTier', () => {
	it('returns null when no class pins the cast tier', () => {
		const actor = createMockActor({ items: [createPoolClass({})], unlockedTier: 4 });
		expect(resolvePinnedCastTier(actor, createSpell(1))).toBeNull();
	});

	it('returns null for cantrips', () => {
		const actor = createMockActor({
			items: [createPoolClass({ castAtHighestTier: true })],
			unlockedTier: 4,
		});
		expect(resolvePinnedCastTier(actor, createSpell(0))).toBeNull();
	});

	it('pins the cast tier to the highest unlocked tier', () => {
		const actor = createMockActor({
			items: [createPoolClass({ castAtHighestTier: true })],
			unlockedTier: 4,
		});
		expect(resolvePinnedCastTier(actor, createSpell(1))).toBe(4);
	});

	it('never pins below the spell base tier', () => {
		const actor = createMockActor({
			items: [createPoolClass({ castAtHighestTier: true })],
			unlockedTier: 0,
		});
		expect(resolvePinnedCastTier(actor, createSpell(2))).toBe(2);
	});
});

describe('exceedsUnlockedSpellTier', () => {
	it('refuses a spell above the tier the caster has unlocked', () => {
		const actor = createMockActor({
			items: [createPoolClass({ castAtHighestTier: true })],
			unlockedTier: 4,
		});
		expect(exceedsUnlockedSpellTier(actor, createSpell(5))).toBe(true);
	});

	it('permits a spell at the unlocked tier', () => {
		const actor = createMockActor({
			items: [createPoolClass({ castAtHighestTier: true })],
			unlockedTier: 4,
		});
		expect(exceedsUnlockedSpellTier(actor, createSpell(4))).toBe(false);
	});

	it('permits a spell below the unlocked tier', () => {
		const actor = createMockActor({
			items: [createPoolClass({ castAtHighestTier: true })],
			unlockedTier: 4,
		});
		expect(exceedsUnlockedSpellTier(actor, createSpell(1))).toBe(false);
	});

	it('permits a cantrip whatever the caster has unlocked', () => {
		const actor = createMockActor({ items: [createPoolClass({})], unlockedTier: 0 });
		expect(exceedsUnlockedSpellTier(actor, createSpell(0))).toBe(false);
	});

	it('refuses any tiered spell for a character who has unlocked nothing', () => {
		const actor = createMockActor({ items: [createPoolClass({})], unlockedTier: 0 });
		expect(exceedsUnlockedSpellTier(actor, createSpell(1))).toBe(true);
	});

	describe('for one use that ignores the unlocked tier', () => {
		const ignores = { ignoresUnlockedTier: true };
		const actor = () => createMockActor({ items: [createPoolClass({})], unlockedTier: 1 });

		it('permits a spell above the unlocked tier, and refuses it on any other use', () => {
			expect(exceedsUnlockedSpellTier(actor(), createSpell(2), ignores)).toBe(false);
			expect(exceedsUnlockedSpellTier(actor(), createSpell(2))).toBe(true);
		});

		it('allows no upcast above the spell tier', () => {
			expect(highestCastTier(actor(), createSpell(2), ignores)).toBe(2);
		});

		it('upcasts up to the unlocked tier when that is higher', () => {
			const higher = createMockActor({ items: [createPoolClass({})], unlockedTier: 3 });
			expect(highestCastTier(higher, createSpell(2), ignores)).toBe(3);
		});
	});

	it('never bounds an actor with no tier ladder', () => {
		const actor = createMockActor({});
		(actor.system as { resources: Record<string, unknown> }).resources = {};
		expect(exceedsUnlockedSpellTier(actor, createSpell(5))).toBe(false);
	});
});

describe('validateSpellCost', () => {
	it('validates nothing when resource spending automation is off', () => {
		setResourceSpendingAutomation(false);
		const actor = createMockActor({ items: [createPoolClass({ poolCurrent: 0 })] });
		const cost = resolveSpellCost(actor, createSpell(1));

		expect(validateSpellCost(actor, cost)).toEqual({ ok: true, overdrawn: false });
	});

	it('passes when the pool can afford the cast', () => {
		const actor = createMockActor({ items: [createPoolClass({ poolCurrent: 2 })] });
		const cost = resolveSpellCost(actor, createSpell(1));

		expect(validateSpellCost(actor, cost)).toEqual({ ok: true, overdrawn: false });
	});

	it('permits an empty pool when a consequence is declared', () => {
		const actor = createMockActor({
			items: [createPoolClass({ poolCurrent: 0, overdraftConsequence: 'halfMaxHpDamage' })],
		});
		const cost = resolveSpellCost(actor, createSpell(1));

		expect(validateSpellCost(actor, cost)).toEqual({ ok: true, overdrawn: true, available: 0 });
	});

	it('blocks an empty pool when no consequence is declared', () => {
		const actor = createMockActor({ items: [createPoolClass({ poolCurrent: 0 })] });
		const cost = resolveSpellCost(actor, createSpell(1));

		const result = validateSpellCost(actor, cost);
		expect(result.ok).toBe(false);
		expect(result.failure).toMatchObject({
			code: 'insufficientCharges',
			required: 1,
			available: 0,
		});
	});

	it('refuses a mana cost the caster cannot cover', () => {
		const actor = createMockActor({ mana: { current: 2, max: 10 } });

		const result = validateSpellCost(actor, { type: 'mana', amount: 3 });

		expect(result.ok).toBe(false);
		expect(result.failure).toMatchObject({ code: 'insufficientMana', required: 3, available: 2 });
	});

	it('passes a mana cost the caster can cover', () => {
		const actor = createMockActor({ mana: { current: 3, max: 10 } });

		expect(validateSpellCost(actor, { type: 'mana', amount: 3 })).toEqual({
			ok: true,
			overdrawn: false,
		});
	});

	it('fails when the declared pool does not exist', () => {
		const classItem = createMockItem({
			id: 'class-1',
			name: 'Test Class',
			type: 'class',
			system: {
				spellcasting: {
					castAtHighestTier: false,
					cost: { poolIdentifier: 'missing-pool', amount: '1', overdraftConsequence: '' },
				},
			},
		});
		const actor = createMockActor({ items: [classItem] });
		const cost = resolveSpellCost(actor, createSpell(1));

		const result = validateSpellCost(actor, cost);
		expect(result.ok).toBe(false);
		expect(result.failure).toMatchObject({ code: 'poolMissing' });
	});
});

describe('spendSpellCost', () => {
	it('deducts an affordable mana cost', async () => {
		const actor = createMockActor({ mana: { current: 5, max: 10 } });

		const outcome = await spendSpellCost(actor, { type: 'mana', amount: 3 });

		expect(outcome).toEqual({ ok: true, overdrawn: false, spent: 3 });
		expect(actor.update).toHaveBeenCalledWith({ 'system.resources.mana.current': 2 });
	});

	it('refuses a mana cost the caster cannot cover and writes nothing', async () => {
		const actor = createMockActor({ mana: { current: 2, max: 10 } });

		const outcome = await spendSpellCost(actor, { type: 'mana', amount: 5 });

		expect(outcome.ok).toBe(false);
		expect(outcome.failure).toMatchObject({ code: 'insufficientMana', required: 5, available: 2 });
		expect(actor.update).not.toHaveBeenCalled();
	});

	it('deducts a pool cost from the stored pool', async () => {
		const classItem = createPoolClass({ poolCurrent: 3 });
		const actor = createMockActor({ items: [classItem] });
		const cost = resolveSpellCost(actor, createSpell(1));

		const outcome = await spendSpellCost(actor, cost);

		expect(outcome).toEqual({ ok: true, overdrawn: false, spent: 1 });
		const stored = classItem.flags.nimble.chargePools['stolen-power'] as { current: number };
		expect(stored.current).toBe(2);
	});

	it('floors the pool at zero and reports the overdraw', async () => {
		const classItem = createPoolClass({
			poolCurrent: 0,
			overdraftConsequence: 'halfMaxHpDamage',
		});
		const actor = createMockActor({ items: [classItem] });
		const cost = resolveSpellCost(actor, createSpell(1));

		const outcome = await spendSpellCost(actor, cost);

		expect(outcome).toEqual({ ok: true, overdrawn: true, spent: 0 });
		const stored = classItem.flags.nimble.chargePools['stolen-power'] as { current: number };
		expect(stored.current).toBe(0);
	});

	it('spends nothing when resource spending automation is off', async () => {
		setResourceSpendingAutomation(false);
		const classItem = createPoolClass({ poolCurrent: 3 });
		const actor = createMockActor({
			items: [classItem],
			mana: { current: 5, max: 10 },
		});

		const manaOutcome = await spendSpellCost(actor, { type: 'mana', amount: 3 });
		const poolOutcome = await spendSpellCost(actor, resolveSpellCost(actor, createSpell(1)));

		expect(manaOutcome).toEqual({ ok: true, overdrawn: false });
		expect(poolOutcome).toEqual({ ok: true, overdrawn: false });
		expect(actor.update).not.toHaveBeenCalled();
		expect(classItem.update).not.toHaveBeenCalled();
	});

	it('spends nothing for a free cast', async () => {
		const actor = createMockActor({ mana: { current: 5, max: 10 } });

		const outcome = await spendSpellCost(actor, { type: 'none' });

		expect(outcome).toEqual({ ok: true, overdrawn: false });
		expect(actor.update).not.toHaveBeenCalled();
	});
});

describe('applyOverdraftConsequence', () => {
	it('damages the caster for half their maximum hit points', async () => {
		const actor = createMockActor({
			items: [createPoolClass({ poolCurrent: 0, overdraftConsequence: 'halfMaxHpDamage' })],
			hpMax: 25,
		});
		const cost = resolveSpellCost(actor, createSpell(1));

		const damage = await applyOverdraftConsequence(actor, cost);

		expect(damage).toBe(12);
		expect(actor.applyDamage).toHaveBeenCalledWith(12);
	});

	it('does nothing when the cost declares no consequence', async () => {
		const actor = createMockActor({
			items: [createPoolClass({ poolCurrent: 0 })],
			hpMax: 25,
		});
		const cost = resolveSpellCost(actor, createSpell(1));

		const damage = await applyOverdraftConsequence(actor, cost);

		expect(damage).toBe(0);
		expect(actor.applyDamage).not.toHaveBeenCalled();
	});
});

/** The mock stores pools as a loose bag, so reading one back needs its shape. */
function poolCurrentOf(item: MockItem, identifier = 'stolen-power'): number {
	return (item.flags.nimble.chargePools[identifier] as { current: number }).current;
}

describe('paying while the pool changes under the confirmation', () => {
	beforeEach(() => setResourceSpendingAutomation(true));

	it('spends normally and deals no damage when the pool is refilled mid-prompt', async () => {
		const classItem = createPoolClass({
			poolCurrent: 0,
			overdraftConsequence: 'halfMaxHpDamage',
			castAtHighestTier: true,
		});
		const actor = createMockActor({ items: [classItem], hpMax: 30 });
		const cost = resolveSpellCost(actor, createSpell(1));

		// The pool is empty when the prompt opens, so an overdraw is offered. A
		// Safe Rest, an ally, or another client refills it while the prompt is up.
		const payment = await spendCastCosts(actor, cost, {
			confirmOverdraft: () => {
				classItem.flags.nimble.chargePools['stolen-power'] = { current: 3, max: 3 };
				return true;
			},
		});

		expect(payment.paid).toBe(true);
		expect(payment.overdrawn).toBeUndefined();
		expect(payment.damage).toBeUndefined();
		expect(actor.applyDamage).not.toHaveBeenCalled();
		expect(poolCurrentOf(classItem)).toBe(2);
	});

	it('still overdraws and applies the consequence when the pool stays empty', async () => {
		const classItem = createPoolClass({
			poolCurrent: 0,
			overdraftConsequence: 'halfMaxHpDamage',
			castAtHighestTier: true,
		});
		const actor = createMockActor({ items: [classItem], hpMax: 30 });
		const cost = resolveSpellCost(actor, createSpell(1));

		const payment = await spendCastCosts(actor, cost, { confirmOverdraft: () => true });

		expect(payment).toMatchObject({ paid: true, overdrawn: true, damage: 15 });
		expect(actor.applyDamage).toHaveBeenCalledWith(15);
	});

	it('pays nothing and reports a cancel when the caster declines the overdraw', async () => {
		const classItem = createPoolClass({
			poolCurrent: 0,
			overdraftConsequence: 'halfMaxHpDamage',
		});
		const actor = createMockActor({ items: [classItem], hpMax: 30 });
		const cost = resolveSpellCost(actor, createSpell(1));

		const payment = await spendCastCosts(actor, cost, { confirmOverdraft: () => false });

		expect(payment).toEqual({ paid: false, cancelled: true });
		expect(actor.applyDamage).not.toHaveBeenCalled();
		expect(poolCurrentOf(classItem)).toBe(0);
	});
});

describe('multiclass cost attribution', () => {
	function createPlainClass(identifier: string) {
		return createMockItem({
			id: `class-${identifier}`,
			name: identifier,
			type: 'class',
			system: { identifier },
		});
	}

	it('charges the pool when the sole class declares one', () => {
		const actor = createMockActor({ items: [createPoolClass({ poolCurrent: 3 })] });

		expect(resolveSpellCost(actor, createSpell(1))).toMatchObject({ type: 'pool' });
	});

	it("does not charge one class's pool for another class's spell", () => {
		const actor = createMockActor({
			items: [createPoolClass({ poolCurrent: 3 }), createPlainClass('mage')],
		});
		const mageSpell = { system: { tier: 2, classes: ['mage'] } };

		expect(resolveSpellCost(actor, mageSpell)).toEqual({ type: 'mana', amount: 2 });
	});

	it('charges the pool for a spell restricted to the declaring class', () => {
		const poolClass = createPoolClass({ poolCurrent: 3 });
		poolClass.system.identifier = 'shadowmancer';
		const actor = createMockActor({ items: [poolClass, createPlainClass('mage')] });
		const shadowSpell = { system: { tier: 2, classes: ['shadowmancer'] } };

		expect(resolveSpellCost(actor, shadowSpell)).toMatchObject({ type: 'pool' });
	});

	it('falls back to mana when a multiclass caster who holds mana names no class', () => {
		const actor = createMockActor({
			items: [createPoolClass({ poolCurrent: 3 }), createPlainClass('mage')],
			mana: { current: 8, max: 12 },
		});

		expect(resolveSpellCost(actor, createSpell(2))).toEqual({ type: 'mana', amount: 2 });
	});

	it('charges the only declared pool when a multiclass caster holds no mana', () => {
		const actor = createMockActor({
			items: [createPoolClass({ poolCurrent: 3 }), createPlainClass('berserker')],
		});

		expect(resolveSpellCost(actor, createSpell(2))).toMatchObject({ type: 'pool' });
	});

	it('reads a mana pool whose max is zeroed but whose base max is not as mana held', () => {
		const actor = createMockActor({
			items: [createPoolClass({ poolCurrent: 3 }), createPlainClass('mage')],
			mana: { current: 0, max: 0, baseMax: 6 } as { current: number; max: number },
		});

		expect(resolveSpellCost(actor, createSpell(2))).toEqual({ type: 'mana', amount: 2 });
	});

	it('falls back to mana when more than one class declares a pool', () => {
		const second = createPoolClass({ poolIdentifier: 'other-power', poolCurrent: 3 });
		second.id = 'class-2';
		const actor = createMockActor({ items: [createPoolClass({ poolCurrent: 3 }), second] });

		expect(resolveSpellCost(actor, createSpell(2))).toEqual({ type: 'mana', amount: 2 });
	});

	it('falls back to mana when a spell is open to two classes that each declare a pool', () => {
		const first = createPoolClass({ poolCurrent: 3 });
		first.system.identifier = 'shadowmancer';
		const second = createPoolClass({ poolIdentifier: 'other-power', poolCurrent: 3 });
		second.id = 'class-2';
		second.system.identifier = 'hexbinder';
		const actor = createMockActor({ items: [first, second] });
		const sharedSpell = { system: { tier: 2, classes: ['shadowmancer', 'hexbinder'] } };

		expect(resolveSpellCost(actor, sharedSpell)).toEqual({ type: 'mana', amount: 2 });
	});

	it("does not pin the cast tier for another class's spell", () => {
		const poolClass = createPoolClass({ poolCurrent: 3 });
		(poolClass.system.spellcasting as { castAtHighestTier: boolean }).castAtHighestTier = true;
		const actor = createMockActor({
			items: [poolClass, createPlainClass('mage')],
			unlockedTier: 4,
		});
		const mageSpell = { system: { tier: 1, classes: ['mage'] } };

		expect(resolvePinnedCastTier(actor, mageSpell)).toBeNull();
	});
});

describe('overdraft level bound', () => {
	function createBoundedActor(classLevel: number, characterLevel = classLevel) {
		const poolClass = createPoolClass({
			poolCurrent: 0,
			overdraftConsequence: 'halfMaxHpDamage',
		});
		poolClass.system.identifier = 'pool-caster';
		(
			poolClass.system.spellcasting as { cost: { overdraftMaxLevel: number | null } }
		).cost.overdraftMaxLevel = 11;
		const actor = createMockActor({ items: [poolClass], hpMax: 20 });
		(actor as unknown as { levels: SpellCostActorLike['levels'] }).levels = {
			character: characterLevel,
			classes: { 'pool-caster': classLevel },
		};
		return actor;
	}

	it('applies the consequence at or below the declared level', async () => {
		setResourceSpendingAutomation(true);
		const actor = createBoundedActor(11);
		const cost = resolveSpellCost(actor, createSpell(1));

		expect(cost).toMatchObject({ overdraftResolvedAtTable: false });
		expect(await applyOverdraftConsequence(actor, cost)).toBe(10);
	});

	it('applies nothing above the declared level, leaving the cost to the table', async () => {
		setResourceSpendingAutomation(true);
		const actor = createBoundedActor(12);
		const cost = resolveSpellCost(actor, createSpell(1));

		expect(cost).toMatchObject({ overdraftResolvedAtTable: true });
		expect(await applyOverdraftConsequence(actor, cost)).toBe(0);
		expect(actor.applyDamage).not.toHaveBeenCalled();
	});

	it('bounds by the level in the declaring class, not the character level', async () => {
		setResourceSpendingAutomation(true);
		const actor = createBoundedActor(5, 12);
		const cost = resolveSpellCost(actor, createSpell(1));

		expect(cost).toMatchObject({ overdraftResolvedAtTable: false });
		expect(await applyOverdraftConsequence(actor, cost)).toBe(10);
	});

	it('finds the level of a class whose identifier falls back to its name', () => {
		const actor = createBoundedActor(12);
		const poolClass = actor.items.contents[0] as MockItem & { identifier?: string };
		poolClass.system.identifier = '';
		poolClass.identifier = 'pool-caster';

		expect(resolveSpellCost(actor, createSpell(1))).toMatchObject({
			overdraftResolvedAtTable: true,
		});
	});

	it('still permits the overdraw above the declared level', () => {
		setResourceSpendingAutomation(true);
		const actor = createBoundedActor(12);
		const cost = resolveSpellCost(actor, createSpell(1));

		expect(validateSpellCost(actor, cost)).toMatchObject({ ok: true, overdrawn: true });
	});

	it('applies the consequence at every level when no bound is declared', async () => {
		setResourceSpendingAutomation(true);
		const actor = createMockActor({
			items: [createPoolClass({ poolCurrent: 0, overdraftConsequence: 'halfMaxHpDamage' })],
			hpMax: 20,
		});
		(actor as unknown as { levels: { character: number } }).levels = { character: 20 };
		const cost = resolveSpellCost(actor, createSpell(1));

		expect(await applyOverdraftConsequence(actor, cost)).toBe(10);
	});
});

describe('formatSpellCostLabel', () => {
	it('renders a mana cost with the localized unit', () => {
		expect(formatSpellCostLabel({ type: 'mana', amount: 3 })).toBe('3 Mana');
	});

	it('renders a pool cost as the amount and the pool label', () => {
		expect(
			formatSpellCostLabel({
				type: 'pool',
				poolIdentifier: 'pilfered-power',
				poolLabel: 'Pilfered Power',
				amount: 1,
				overdraftConsequence: 'halfMaxHpDamage',
				overdraftResolvedAtTable: false,
			}),
		).toBe('1 Pilfered Power');
	});

	it('renders the pool cost through the language file', () => {
		const format = vi.spyOn(game.i18n, 'format').mockReturnValue('Pilfered Power x1');

		try {
			expect(
				formatSpellCostLabel({
					type: 'pool',
					poolIdentifier: 'pilfered-power',
					poolLabel: 'Pilfered Power',
					amount: 1,
					overdraftConsequence: '',
					overdraftResolvedAtTable: false,
				}),
			).toBe('Pilfered Power x1');
			expect(format).toHaveBeenCalledWith('NIMBLE.ui.heroicActions.poolCost', {
				cost: '1',
				pool: 'Pilfered Power',
			});
		} finally {
			format.mockRestore();
		}
	});

	it('renders nothing for a free cast', () => {
		expect(formatSpellCostLabel({ type: 'none' })).toBeNull();
		expect(formatSpellCostLabel({ type: 'mana', amount: 0 })).toBeNull();
	});
});

describe('synthesizePinnedUpcast', () => {
	function scalingSpell(tier: number, mode: string) {
		return { system: { tier, scaling: { mode } } };
	}

	it('synthesizes the pinned tier for a scaling spell below it', () => {
		expect(synthesizePinnedUpcast(scalingSpell(1, 'upcast'), 4)).toEqual({
			manaToSpend: 4,
			choiceIndex: undefined,
		});
	});

	it('selects the first choice for a choice-scaled spell', () => {
		expect(synthesizePinnedUpcast(scalingSpell(1, 'upcastChoice'), 3)).toEqual({
			manaToSpend: 3,
			choiceIndex: 0,
		});
	});

	it('synthesizes nothing when no tier is pinned', () => {
		expect(synthesizePinnedUpcast(scalingSpell(1, 'upcast'), null)).toBeNull();
	});

	it('synthesizes nothing for a spell that does not scale', () => {
		expect(synthesizePinnedUpcast(scalingSpell(1, 'none'), 4)).toBeNull();
		expect(synthesizePinnedUpcast({ system: { tier: 1 } }, 4)).toBeNull();
	});

	it('synthesizes nothing for a cantrip', () => {
		expect(synthesizePinnedUpcast(scalingSpell(0, 'upcast'), 4)).toBeNull();
	});

	it('synthesizes nothing when the pinned tier adds no upcast steps', () => {
		expect(synthesizePinnedUpcast(scalingSpell(3, 'upcast'), 3)).toBeNull();
	});

	it("leaves a spell above the caster's unlocked tier at its own tier", () => {
		// resolvePinnedCastTier floors at the spell's tier, so a tier-5 spell held
		// by a caster who has unlocked tier 2 pins at 5. Synthesizing that would
		// exceed the upcast tier bound and error the cast.
		expect(synthesizePinnedUpcast(scalingSpell(5, 'upcast'), 5)).toBeNull();
	});
});

describe('resolveEffectiveCastTier', () => {
	function scalingSpell(tier: number, mode: string) {
		return { system: { tier, scaling: { mode } } };
	}

	it('resolves the pinned tier for a spell that scales to it', () => {
		expect(resolveEffectiveCastTier(scalingSpell(1, 'upcast'), 5)).toBe(5);
		expect(resolveEffectiveCastTier(scalingSpell(1, 'upcastChoice'), 5)).toBe(5);
	});

	it('resolves nothing for a spell that does not scale', () => {
		expect(resolveEffectiveCastTier(scalingSpell(1, 'none'), 5)).toBeNull();
		expect(resolveEffectiveCastTier({ system: { tier: 1 } }, 5)).toBeNull();
	});

	it('resolves nothing for a cantrip', () => {
		expect(resolveEffectiveCastTier(scalingSpell(0, 'upcast'), 5)).toBeNull();
	});

	it('resolves nothing when no tier is pinned', () => {
		expect(resolveEffectiveCastTier(scalingSpell(1, 'upcast'), null)).toBeNull();
	});
});

describe('the grant settings of a Granted Spell', () => {
	type Settings = { castTier?: number | null; mana?: string; unlockedTier?: string };

	function grantSource(settings: Settings = {}): MockItem {
		const item = createMockItem({ id: 'shield', name: 'Shield of Light', type: 'object' });
		item.rules = new Map([
			[
				'grant',
				{
					type: 'grantSpells',
					id: 'grant',
					castTier: null,
					mana: 'normal',
					unlockedTier: 'normal',
					...settings,
				},
			],
		]);
		return item;
	}

	function grantedSpell(tier: number, scaling = 'upcast') {
		return {
			system: { tier, scaling: { mode: scaling } },
			flags: { nimble: { grantedSpell: { item: 'shield', rule: 'grant' } } },
		};
	}

	function ownSpell(tier: number, scaling = 'upcast') {
		return { system: { tier, scaling: { mode: scaling } } };
	}

	function hero(settings: Settings = {}, extra: MockItem[] = [], unlockedTier = 2) {
		return createMockActor({
			items: [grantSource(settings), ...extra],
			mana: { current: 10, max: 10 },
			unlockedTier,
		});
	}

	describe('with every setting at normal', () => {
		it('costs its tier in mana, as a known spell does', () => {
			const actor = hero();
			expect(resolveSpellCost(actor, grantedSpell(2))).toEqual({ type: 'mana', amount: 2 });
			expect(grantPaidTier(actor, grantedSpell(2))).toBe(0);
		});

		it('is refused above the unlocked tier, as a known spell is', () => {
			const actor = hero();
			expect(exceedsUnlockedSpellTier(actor, grantedSpell(3))).toBe(true);
			expect(exceedsUnlockedSpellTier(actor, grantedSpell(2))).toBe(false);
		});

		it('upcasts up to the unlocked tier', () => {
			expect(highestCastTier(hero(), grantedSpell(1))).toBe(2);
		});

		it('has no pinned tier', () => {
			expect(resolvePinnedCastTier(hero(), grantedSpell(1))).toBeNull();
		});
	});

	describe('always tier X', () => {
		it('pins the cast to tier X', () => {
			const actor = hero({ castTier: 2 });
			const spell = grantedSpell(1);
			const pinned = resolvePinnedCastTier(actor, spell);
			expect(pinned).toBe(2);
			expect(resolveEffectiveCastTier(spell, pinned)).toBe(2);
		});

		it("wins over a class's cast at the highest tier", () => {
			const shadowmancer = hero({ castTier: 2 }, [createPoolClass({ castAtHighestTier: true })], 4);
			expect(resolvePinnedCastTier(shadowmancer, grantedSpell(1))).toBe(2);
		});

		it("leaves the hero's own copy at the class pin", () => {
			const shadowmancer = hero({ castTier: 2 }, [createPoolClass({ castAtHighestTier: true })], 4);
			expect(resolvePinnedCastTier(shadowmancer, ownSpell(1))).toBe(4);
		});

		it('never pins below the spell tier', () => {
			expect(resolvePinnedCastTier(hero({ castTier: 1 }), grantedSpell(2))).toBe(2);
		});

		it('is refused when tier X is above the unlocked tier', () => {
			expect(exceedsUnlockedSpellTier(hero({ castTier: 4 }), grantedSpell(1))).toBe(true);
		});

		it('casts at tier X above the unlocked tier when the grant ignores it', () => {
			const actor = hero({ castTier: 4, unlockedTier: 'ignore' });
			expect(exceedsUnlockedSpellTier(actor, grantedSpell(1))).toBe(false);
			expect(highestCastTier(actor, grantedSpell(1))).toBe(4);
		});
	});

	describe('no mana', () => {
		it('pays the cast tier', () => {
			const actor = hero({ mana: 'none' });
			expect(grantPaidTier(actor, grantedSpell(2))).toBe(2);
		});

		it('pays a fixed tier', () => {
			const actor = hero({ mana: 'none', castTier: 2 });
			expect(grantPaidTier(actor, grantedSpell(1))).toBe(2);
		});

		it('pays the cast tier, so a rule that adds mana adds nothing to it', () => {
			const actor = hero({ mana: 'none' });
			expect(withGrantManaCostChange(actor, grantedSpell(2), 1)).toBe(0);
			expect(withGrantManaCostChange(actor, grantedSpell(2), -1)).toBe(-1);
			expect(withGrantManaCostChange(hero(), grantedSpell(2), 1)).toBe(1);
		});

		it('costs no mana at the cast tier, and the mana above it on an upcast', () => {
			const actor = hero({ mana: 'none' });
			expect(resolveSpellCost(actor, grantedSpell(2))).toEqual({ type: 'mana', amount: 0 });
			expect(resolveSpellCost(actor, grantedSpell(2), { castTier: 3 })).toEqual({
				type: 'mana',
				amount: 1,
			});
		});

		it('costs no mana at a fixed tier', () => {
			const actor = hero({ mana: 'none', castTier: 2 });
			expect(resolveSpellCost(actor, grantedSpell(1), { castTier: 2 })).toEqual({
				type: 'mana',
				amount: 0,
			});
		});

		it('takes nothing off a cantrip', () => {
			expect(grantPaidTier(hero({ mana: 'none' }), grantedSpell(0))).toBe(0);
		});

		it('pays a class pool cost too', () => {
			const actor = hero({ mana: 'none' }, [createPoolClass({})]);
			expect(resolveSpellCost(actor, grantedSpell(2))).toMatchObject({ type: 'pool', amount: 0 });
		});

		it("leaves the cost of the hero's own copy as it is", () => {
			const actor = hero({ mana: 'none' }, [createPoolClass({})]);
			expect(grantPaidTier(actor, ownSpell(2))).toBe(0);
			expect(resolveSpellCost(actor, ownSpell(2))).toMatchObject({ type: 'pool', amount: 1 });
		});
	});

	describe('ignore the unlocked tier', () => {
		it('casts a spell above the unlocked tier', () => {
			const actor = hero({ unlockedTier: 'ignore' });
			expect(exceedsUnlockedSpellTier(actor, grantedSpell(5))).toBe(false);
		});

		it('allows no upcast above the spell tier when the spell is above the unlocked tier', () => {
			expect(highestCastTier(hero({ unlockedTier: 'ignore' }), grantedSpell(5))).toBe(5);
		});

		it('still upcasts only up to the unlocked tier', () => {
			expect(highestCastTier(hero({ unlockedTier: 'ignore' }, [], 3), grantedSpell(1))).toBe(3);
		});

		it("leaves the hero's own copy refused above the unlocked tier", () => {
			const actor = hero({ unlockedTier: 'ignore' });
			expect(exceedsUnlockedSpellTier(actor, ownSpell(5))).toBe(true);
			expect(highestCastTier(actor, ownSpell(1))).toBe(2);
		});
	});

	describe('the mana a sheet shows for the cast', () => {
		it('is the spell tier with every setting at normal', () => {
			expect(castManaOf(hero(), grantedSpell(2))).toBe(2);
		});

		it('is the fixed tier', () => {
			expect(castManaOf(hero({ castTier: 2 }), grantedSpell(1))).toBe(2);
		});

		it('is 0 with no mana', () => {
			expect(castManaOf(hero({ mana: 'none', castTier: 2 }), grantedSpell(1))).toBe(0);
		});
	});

	it('reads the settings at cast time, so an edit of the rule reaches the spell', () => {
		const actor = hero();
		expect(exceedsUnlockedSpellTier(actor, grantedSpell(5))).toBe(true);
		const rule = actor.items.contents[0].rules.get('grant')!;
		rule.unlockedTier = 'ignore';
		expect(exceedsUnlockedSpellTier(actor, grantedSpell(5))).toBe(false);
	});

	it('casts normally when the grant it links to is gone', () => {
		const actor = createMockActor({ mana: { current: 10, max: 10 }, unlockedTier: 2 });
		expect(exceedsUnlockedSpellTier(actor, grantedSpell(5))).toBe(true);
		expect(grantPaidTier(actor, grantedSpell(2))).toBe(0);
	});

	it('has no upcast bound for an actor with no tier ladder', () => {
		const actor = hero({ unlockedTier: 'ignore' });
		(actor.system as { resources: Record<string, unknown> }).resources = {};
		expect(highestCastTier(actor, grantedSpell(5))).toBeNull();
	});
});
