import { describe, expect, it, vi } from 'vitest';
import { ChargePoolRuleConfig } from '#utils/chargePool/chargePoolRuleConfig.js';
import { Predicate } from '../../../etc/Predicate.js';
import { UNUSABLE_REASON, type UnusableReason } from '../../actorTransformation/unusableReason.js';
import { withDiceCountsWorkedOut } from '../../damage/firstDiceOf.js';
import { formulaValue } from '../../rolls/displayFormula.js';
import {
	applyRecoveryTriggersToPools,
	areChargePoolMapsEqual,
	buildEffectiveChargePoolMap,
	findConflictingVariablePools,
	getChargeConsumers,
	getChargePoolMapFromActor,
	getChargePoolRollData,
	resolveFormulaToInteger,
} from '../helpers.js';
import type {
	CharacterActorLike,
	ChargeConsumerRuleLike,
	ChargePoolRuleLike,
	ModifyPoolRuleLike,
	RuleBackedItem,
} from '../types.js';

type MockRule = (ChargePoolRuleLike | ChargeConsumerRuleLike | ModifyPoolRuleLike) & {
	type: string;
	id?: string;
	disabled?: boolean;
	appliesTo?: () => boolean;
	priority?: number;
};

type MockItem = {
	id: string;
	name: string;
	rules: Map<string, MockRule>;
	flags: Record<string, Record<string, unknown>>;
	unusable?: UnusableReason | null;
};

type MockActor = CharacterActorLike & {
	flags: Record<string, Record<string, unknown>>;
};

function createMockItem(
	id: string,
	name: string,
	rules: MockRule[],
	flags: Record<string, Record<string, unknown>> = {},
): MockItem {
	return {
		id,
		name,
		rules: new Map(rules.map((rule, idx) => [String(idx), rule])),
		flags,
	};
}

function createMockActor(
	items: MockItem[],
	rollData: Record<string, unknown> = {},
	actorFlags: Record<string, Record<string, unknown>> = {},
): MockActor {
	return {
		type: 'character',
		system: { levelUpHistory: [] },
		items: {
			contents: items,
			get: (id: string) => items.find((i) => i.id === id),
		},
		// Mirrors NimbleBaseActor#prepareRules: every owned item's rules, flattened.
		rules: items.flatMap((item) => [...item.rules.values()]),
		flags: actorFlags,
		getRollData: vi.fn(() => rollData),
	} as unknown as MockActor;
}

/** A "+1 Max Combat Die"-style granted item: one item, one bonus. */
function createPoolMaxBonusItem(id: string, poolIdentifier: string, amount: number): MockItem {
	return createMockItem(id, `+${amount} Max Combat Die`, [
		{
			type: 'poolMaxBonus',
			poolIdentifier,
			amount,
			appliesToPool: (identifier: string) => identifier === poolIdentifier && amount !== 0,
		} as unknown as MockRule,
	]);
}

describe('charge pool modifier predicate gating', () => {
	it('skips modifyPool charge rules whose appliesTo() returns false', () => {
		// Base pool max=3; modifier wants +2 but its predicate returns false
		// (e.g. level gate not yet met). Resulting max should stay at 3.
		const actor = createMockActor([
			createMockItem('item-1', 'Mana', [
				{
					type: 'chargePool',
					id: 'mana-rule',
					identifier: 'mana',
					scope: 'item',
					max: '3',
					initial: 'max',
				} as MockRule,
			]),
			createMockItem('feat-1', 'Mana Boost L5', [
				{
					type: 'modifyPool',
					id: 'mod-l5',
					poolType: 'charge',
					poolIdentifier: 'mana',
					maxDelta: '+2',
					appliesTo: () => false,
				} as MockRule,
			]),
		]);

		const map = buildEffectiveChargePoolMap(actor);
		const pool = Object.values(map)[0];
		expect(pool.max).toBe(3);
	});

	it('applies modifyPool charge rules whose appliesTo() returns true', () => {
		const actor = createMockActor([
			createMockItem('item-1', 'Mana', [
				{
					type: 'chargePool',
					id: 'mana-rule',
					identifier: 'mana',
					scope: 'item',
					max: '3',
					initial: 'max',
				} as MockRule,
			]),
			createMockItem('feat-1', 'Mana Boost L5', [
				{
					type: 'modifyPool',
					id: 'mod-l5',
					poolType: 'charge',
					poolIdentifier: 'mana',
					maxDelta: '+2',
					appliesTo: () => true,
				} as MockRule,
			]),
		]);

		const map = buildEffectiveChargePoolMap(actor);
		const pool = Object.values(map)[0];
		expect(pool.max).toBe(5);
	});

	it('ignores modifyPool rules targeting dice pools', () => {
		const actor = createMockActor([
			createMockItem('item-1', 'Mana', [
				{
					type: 'chargePool',
					id: 'mana-rule',
					identifier: 'mana',
					scope: 'item',
					max: '3',
					initial: 'max',
				} as MockRule,
			]),
			createMockItem('feat-1', 'Wrong Type', [
				{
					type: 'modifyPool',
					id: 'mod-dice',
					poolType: 'dice',
					poolIdentifier: 'mana',
					maxDelta: '+2',
				} as MockRule,
			]),
		]);

		const map = buildEffectiveChargePoolMap(actor);
		const pool = Object.values(map)[0];
		expect(pool.max).toBe(3);
	});

	it('stacks multiple charge modifiers (later priority wins for last write semantics)', () => {
		const actor = createMockActor([
			createMockItem('item-1', 'Mana', [
				{
					type: 'chargePool',
					id: 'mana-rule',
					identifier: 'mana',
					scope: 'item',
					max: '3',
					initial: 'max',
				} as MockRule,
			]),
			createMockItem('feat-1', 'Boost +1', [
				{
					type: 'modifyPool',
					id: 'mod-a',
					poolType: 'charge',
					poolIdentifier: 'mana',
					maxDelta: '+1',
					priority: 1,
				} as MockRule,
			]),
			createMockItem('feat-2', 'Boost +2', [
				{
					type: 'modifyPool',
					id: 'mod-b',
					poolType: 'charge',
					poolIdentifier: 'mana',
					maxDelta: '+2',
					priority: 2,
				} as MockRule,
			]),
		]);

		const map = buildEffectiveChargePoolMap(actor);
		const pool = Object.values(map)[0];
		// 3 + 1 + 2 = 6
		expect(pool.max).toBe(6);
	});
});

describe('charge pool max bonus (poolMaxBonus rules on owned items)', () => {
	const combatDicePool = (max: string) =>
		createMockItem('ffab', 'Fit for Any Battlefield', [
			{
				type: 'chargePool',
				id: 'combat-dice-pool',
				identifier: 'combat-dice',
				scope: 'item',
				max,
				initial: 'zero',
			} as MockRule,
		]);

	it('adds the bonus from a granted item to the resolved max', () => {
		// Commander with STR 3 → base 3 combat dice; holds one "+1 Max Combat Die".
		const actor = createMockActor(
			[combatDicePool('@strength'), createPoolMaxBonusItem('bonus1', 'combat-dice', 1)],
			{ strength: 3 },
		);

		const pool = Object.values(buildEffectiveChargePoolMap(actor))[0];
		expect(pool.max).toBe(4);
	});

	it('accumulates one bonus per granted item', () => {
		const actor = createMockActor(
			[
				combatDicePool('@strength'),
				createPoolMaxBonusItem('bonus1', 'combat-dice', 1),
				createPoolMaxBonusItem('bonus2', 'combat-dice', 1),
			],
			{ strength: 3 },
		);

		const pool = Object.values(buildEffectiveChargePoolMap(actor))[0];
		expect(pool.max).toBe(5);
	});

	it('ignores a bonus that names a different pool', () => {
		const actor = createMockActor(
			[combatDicePool('@strength'), createPoolMaxBonusItem('bonus1', 'fury', 2)],
			{ strength: 3 },
		);

		const pool = Object.values(buildEffectiveChargePoolMap(actor))[0];
		expect(pool.max).toBe(3);
	});

	it('drops the bonus when the granted item is removed', () => {
		const actor = createMockActor([combatDicePool('@strength')], { strength: 3 });

		const pool = Object.values(buildEffectiveChargePoolMap(actor))[0];
		expect(pool.max).toBe(3);
	});
});

describe('charge consumer predicate gating', () => {
	function createConsumerItem(consumer: MockRule): MockItem {
		return createMockItem('item-1', 'Charged Feature', [
			{
				type: 'chargePool',
				id: 'pool-rule',
				identifier: 'focus',
				scope: 'item',
				max: '1',
				initial: 'max',
			} as MockRule,
			consumer,
		]);
	}

	it('skips a consumer whose appliesTo() returns false', () => {
		const item = createConsumerItem({
			type: 'chargeConsumer',
			id: 'consumer-rule',
			poolIdentifier: 'focus',
			poolScope: 'item',
			cost: '1',
			appliesTo: () => false,
		} as MockRule);
		const actor = createMockActor([item]);

		expect(getChargeConsumers(actor, item as unknown as RuleBackedItem)).toEqual([]);
	});

	it('keeps a consumer whose appliesTo() returns true', () => {
		const item = createConsumerItem({
			type: 'chargeConsumer',
			id: 'consumer-rule',
			poolIdentifier: 'focus',
			poolScope: 'item',
			cost: '1',
			appliesTo: () => true,
		} as MockRule);
		const actor = createMockActor([item]);

		expect(getChargeConsumers(actor, item as unknown as RuleBackedItem)).toEqual([
			{
				poolId: 'focus',
				poolIdentifier: 'focus',
				cost: 1,
				variable: false,
				maxCost: null,
			},
		]);
	});

	it('keeps a consumer that has no appliesTo at all', () => {
		const item = createConsumerItem({
			type: 'chargeConsumer',
			id: 'consumer-rule',
			poolIdentifier: 'focus',
			poolScope: 'item',
			cost: '1',
		} as MockRule);
		const actor = createMockActor([item]);

		expect(getChargeConsumers(actor, item as unknown as RuleBackedItem)).toEqual([
			{
				poolId: 'focus',
				poolIdentifier: 'focus',
				cost: 1,
				variable: false,
				maxCost: null,
			},
		]);
	});
});

describe('variable charge consumers', () => {
	function createVariableConsumerItem(overrides: Partial<MockRule> = {}): MockItem {
		return createMockItem('item-1', 'Flexible Feature', [
			{
				type: 'chargePool',
				id: 'pool-rule',
				identifier: 'focus',
				scope: 'item',
				max: '10',
				initial: 'max',
			} as MockRule,
			{
				type: 'chargeConsumer',
				id: 'consumer-rule',
				poolIdentifier: 'focus',
				poolScope: 'item',
				costMode: 'variable',
				cost: '1',
				maxCost: '',
				...overrides,
			} as MockRule,
		]);
	}

	it('is hidden from callers that spend a fixed cost', () => {
		const item = createVariableConsumerItem();
		const actor = createMockActor([item]);

		expect(getChargeConsumers(actor, item as unknown as RuleBackedItem)).toEqual([]);
	});

	describe('two of them on one pool', () => {
		function createDoubleSpendItem(secondConsumer: Partial<MockRule> = {}): MockItem {
			return createMockItem('item-1', 'Flexible Feature', [
				{
					type: 'chargePool',
					id: 'pool-rule',
					identifier: 'focus',
					scope: 'item',
					max: '10',
					initial: 'max',
				} as MockRule,
				{
					type: 'chargeConsumer',
					id: 'consumer-a',
					poolIdentifier: 'focus',
					poolScope: 'item',
					costMode: 'variable',
					cost: '1',
					maxCost: '',
				} as MockRule,
				{
					type: 'chargeConsumer',
					id: 'consumer-b',
					poolIdentifier: 'focus',
					poolScope: 'item',
					costMode: 'variable',
					cost: '2',
					maxCost: '',
					...secondConsumer,
				} as MockRule,
			]);
		}

		it('is reported as a conflict, naming the pool once', () => {
			const item = createDoubleSpendItem();
			const actor = createMockActor([item]);

			expect(findConflictingVariablePools(actor, item as unknown as RuleBackedItem)).toMatchObject([
				{ poolId: 'focus', poolIdentifier: 'focus' },
			]);
		});

		it('is not a conflict when only one of them is variable', () => {
			const item = createDoubleSpendItem({ costMode: 'fixed' } as Partial<MockRule>);
			const actor = createMockActor([item]);

			expect(findConflictingVariablePools(actor, item as unknown as RuleBackedItem)).toEqual([]);
		});

		it('is not a conflict when they spend from different pools', () => {
			const item = createDoubleSpendItem({ poolIdentifier: 'resolve' } as Partial<MockRule>);
			const actor = createMockActor([item]);

			expect(findConflictingVariablePools(actor, item as unknown as RuleBackedItem)).toEqual([]);
		});

		it('is not a conflict when a predicate rules the second one out', () => {
			const item = createDoubleSpendItem({ appliesTo: () => false } as Partial<MockRule>);
			const actor = createMockActor([item]);

			expect(findConflictingVariablePools(actor, item as unknown as RuleBackedItem)).toEqual([]);
		});
	});

	it('is reported with its minimum and an open ceiling when asked for', () => {
		const item = createVariableConsumerItem();
		const actor = createMockActor([item]);

		expect(
			getChargeConsumers(actor, item as unknown as RuleBackedItem, { includeVariable: true }),
		).toEqual([
			{
				poolId: 'focus',
				poolIdentifier: 'focus',
				cost: 1,
				variable: true,
				maxCost: null,
			},
		]);
	});

	it('resolves a maxCost formula into the reported ceiling', () => {
		const item = createVariableConsumerItem({ maxCost: '3' } as Partial<MockRule>);
		const actor = createMockActor([item]);

		expect(
			getChargeConsumers(actor, item as unknown as RuleBackedItem, { includeVariable: true })[0]
				.maxCost,
		).toBe(3);
	});
});

describe('cross-item pool spending', () => {
	// An item-scoped pool id is the bare identifier, which is what lets a second
	// feature spend from a pool a first feature declares (a subclass feature
	// drawing on its base class's pool, say) without an actor-scoped pool.
	function createPoolAndConsumerItems(): { poolItem: MockItem; consumerItem: MockItem } {
		return {
			poolItem: createMockItem('item-1', 'Pool Owner', [
				{
					type: 'chargePool',
					id: 'pool-rule',
					identifier: 'focus',
					label: 'Focus',
					scope: 'item',
					max: '10',
					initial: 'max',
				} as MockRule,
			]),
			consumerItem: createMockItem('item-2', 'Other Feature', [
				{
					type: 'chargeConsumer',
					id: 'other-consumer',
					poolIdentifier: 'focus',
					poolScope: 'item',
					cost: '2',
				} as MockRule,
			]),
		};
	}

	it('resolves a consumer on one item to a pool declared on another', () => {
		const { poolItem, consumerItem } = createPoolAndConsumerItems();
		const actor = createMockActor([poolItem, consumerItem]);

		const [consumer] = getChargeConsumers(actor, consumerItem as unknown as RuleBackedItem);

		expect(consumer).toMatchObject({ poolId: 'focus', poolIdentifier: 'focus', cost: 2 });
		expect(buildEffectiveChargePoolMap(actor)[consumer!.poolId]).toMatchObject({
			identifier: 'focus',
			sourceItemId: 'item-1',
			current: 10,
		});
	});

	it('resolves a variable consumer on one item to the other item pool', () => {
		const { poolItem } = createPoolAndConsumerItems();
		const variableConsumer = createMockItem('item-2', 'Other Feature', [
			{
				type: 'chargeConsumer',
				id: 'other-consumer',
				poolIdentifier: 'focus',
				poolScope: 'item',
				costMode: 'variable',
				cost: '1',
				maxCost: '4',
			} as MockRule,
		]);
		const actor = createMockActor([poolItem, variableConsumer]);

		expect(
			getChargeConsumers(actor, variableConsumer as unknown as RuleBackedItem, {
				includeVariable: true,
			}),
		).toEqual([
			{
				poolId: 'focus',
				poolIdentifier: 'focus',
				cost: 1,
				variable: true,
				maxCost: 4,
			},
		]);
	});
});

describe('charge pool predicate gating', () => {
	function createPoolItem(pool: MockRule): MockItem {
		return createMockItem('item-1', 'Gated Feature', [pool]);
	}

	const basePool = {
		type: 'chargePool',
		id: 'pool-rule',
		identifier: 'focus',
		scope: 'item',
		max: '1',
		initial: 'max',
	};

	it('omits a pool whose appliesTo() returns false', () => {
		// A pool only a later feature uses should not sit on the sheet showing a
		// full badge that never changes until that feature is gained.
		const item = createPoolItem({ ...basePool, appliesTo: () => false } as MockRule);
		const actor = createMockActor([item]);

		expect(buildEffectiveChargePoolMap(actor)).toEqual({});
	});

	it('keeps a pool whose appliesTo() returns true', () => {
		const item = createPoolItem({ ...basePool, appliesTo: () => true } as MockRule);
		const actor = createMockActor([item]);

		expect(Object.keys(buildEffectiveChargePoolMap(actor))).toEqual(['focus']);
	});

	it('keeps a pool that carries no appliesTo at all', () => {
		const item = createPoolItem({ ...basePool } as MockRule);
		const actor = createMockActor([item]);

		expect(Object.keys(buildEffectiveChargePoolMap(actor))).toEqual(['focus']);
	});
});

describe('charge pool modifier contributed recoveries', () => {
	function actorWithModifiers(modifiers: Partial<MockRule>[], poolMax = '3') {
		return createMockActor([
			createMockItem('item-1', 'Signature Ability', [
				{
					type: 'chargePool',
					id: 'uses-rule',
					identifier: 'uses',
					scope: 'item',
					max: poolMax,
					initial: 'max',
					recoveries: [{ trigger: 'safeRest', mode: 'refresh', value: '1' }],
				} as MockRule,
			]),
			...modifiers.map((modifier, index) =>
				createMockItem(`feat-${index}`, `Granting Feature ${index}`, [
					{
						type: 'modifyPool',
						id: `mod-${index}`,
						poolType: 'charge',
						poolIdentifier: 'uses',
						...modifier,
					} as MockRule,
				]),
			),
		]);
	}

	const encounterStart = { trigger: 'encounterStart', mode: 'add', value: '1' };

	it('appends contributed recoveries after the pool own', () => {
		// A feature can give an existing pool a new way to come back without the
		// pool's own rule knowing about it, which is otherwise impossible: a
		// recovery entry cannot be declared cross-item.
		const actor = actorWithModifiers([{ addRefills: [encounterStart], appliesTo: () => true }]);

		const pool = Object.values(buildEffectiveChargePoolMap(actor))[0];
		expect(pool.recoveries).toEqual([
			{ trigger: 'safeRest', mode: 'refresh', value: '1' },
			encounterStart,
		]);
	});

	it('contributes nothing while the modifier predicate does not hold', () => {
		const actor = actorWithModifiers([{ addRefills: [encounterStart], appliesTo: () => false }]);

		const pool = Object.values(buildEffectiveChargePoolMap(actor))[0];
		expect(pool.recoveries).toEqual([{ trigger: 'safeRest', mode: 'refresh', value: '1' }]);
	});

	it('drops a contributed entry whose trigger charge pools do not have', () => {
		// The modifier trigger vocabulary is the union of both pool types, so one
		// only dice pools dispatch must not reach a charge pool.
		const actor = actorWithModifiers([
			{
				addRefills: [{ trigger: 'onAttacked', mode: 'add', value: '1' }, encounterStart],
				appliesTo: () => true,
			},
		]);

		const pool = Object.values(buildEffectiveChargePoolMap(actor))[0];
		expect(pool.recoveries).toEqual([
			{ trigger: 'safeRest', mode: 'refresh', value: '1' },
			encounterStart,
		]);
	});

	it('drops a contributed entry whose mode charge pools cannot perform', () => {
		// The mode list is the dice one, which is wider. Coercing `clear` to the
		// default would empty nothing and add instead, the opposite of the ask.
		const actor = actorWithModifiers([
			{
				addRefills: [{ trigger: 'encounterStart', mode: 'clear', value: '1' }],
				appliesTo: () => true,
			},
		]);

		const pool = Object.values(buildEffectiveChargePoolMap(actor))[0];
		expect(pool.recoveries).toEqual([{ trigger: 'safeRest', mode: 'refresh', value: '1' }]);
	});

	it('leaves the pool alone when the modifier contributes no entries', () => {
		const actor = actorWithModifiers([{ maxDelta: '+1', appliesTo: () => true }]);

		const pool = Object.values(buildEffectiveChargePoolMap(actor))[0];
		expect(pool.max).toBe(4);
		expect(pool.recoveries).toEqual([{ trigger: 'safeRest', mode: 'refresh', value: '1' }]);
	});

	it('raises the pool when the contributed trigger fires, clamped at max', () => {
		const actor = actorWithModifiers([{ addRefills: [encounterStart], appliesTo: () => true }]);
		const pools = buildEffectiveChargePoolMap(actor);
		const poolId = Object.keys(pools)[0];

		pools[poolId].current = 1;
		const raised = applyRecoveryTriggersToPools(actor, pools, ['encounterStart']);
		expect(raised[poolId].current).toBe(2);

		// A full pool gains nothing, which is what regaining a spent use means.
		raised[poolId].current = 3;
		expect(applyRecoveryTriggersToPools(actor, raised, ['encounterStart'])[poolId].current).toBe(3);
	});

	it('stacks two modifiers contributing to the same pool', () => {
		const actor = actorWithModifiers(
			[
				{ addRefills: [encounterStart], appliesTo: () => true },
				{ addRefills: [encounterStart], appliesTo: () => true },
			],
			'5',
		);
		const pools = buildEffectiveChargePoolMap(actor);
		const poolId = Object.keys(pools)[0];

		pools[poolId].current = 0;
		expect(applyRecoveryTriggersToPools(actor, pools, ['encounterStart'])[poolId].current).toBe(2);
	});

	it('honours a contributed entry own predicate when the trigger fires', () => {
		const gated = { ...encounterStart, predicate: { self: 'raging' } };
		const actor = actorWithModifiers([{ addRefills: [gated], appliesTo: () => true }]);
		const pools = buildEffectiveChargePoolMap(actor);
		const poolId = Object.keys(pools)[0];
		pools[poolId].current = 0;

		// No domain, so the condition does not hold and the recovery is skipped.
		expect(applyRecoveryTriggersToPools(actor, pools, ['encounterStart'])[poolId].current).toBe(0);

		(actor as unknown as { getDomain: () => Set<string> }).getDomain = () =>
			new Set(['self:raging']);
		expect(applyRecoveryTriggersToPools(actor, pools, ['encounterStart'])[poolId].current).toBe(1);
	});
});

describe('charge pool own recoveries: healed trigger and condition', () => {
	function actorWithRecoveries(recoveries: unknown[], tags: string[] = []) {
		const actor = createMockActor([
			createMockItem('item-1', 'Feature', [
				{
					type: 'chargePool',
					id: 'uses-rule',
					identifier: 'uses',
					scope: 'item',
					max: '3',
					initial: 'max',
					recoveries,
				} as MockRule,
			]),
		]);
		(actor as unknown as { getDomain: () => Set<string> }).getDomain = () => new Set(tags);
		return actor;
	}

	function emptyPool(actor: MockActor) {
		const pools = buildEffectiveChargePoolMap(actor);
		const poolId = Object.keys(pools)[0];
		pools[poolId].current = 0;
		return { pools, poolId };
	}

	const healed = { trigger: 'onHealed', mode: 'add', value: '1' };

	it('applies a recovery on the healed trigger', () => {
		const actor = actorWithRecoveries([healed]);
		const { pools, poolId } = emptyPool(actor);

		expect(applyRecoveryTriggersToPools(actor, pools, ['onHealed'])[poolId].current).toBe(1);
		expect(applyRecoveryTriggersToPools(actor, pools, ['onWound'])[poolId].current).toBe(0);
	});

	it('applies a conditional recovery only while the actor has the tag', () => {
		const gated = { ...healed, predicate: { self: 'fullHp' } };

		const notFull = actorWithRecoveries([gated], ['self:bloodied']);
		const a = emptyPool(notFull);
		expect(applyRecoveryTriggersToPools(notFull, a.pools, ['onHealed'])[a.poolId].current).toBe(0);

		const full = actorWithRecoveries([gated], ['self:fullHp']);
		const b = emptyPool(full);
		expect(applyRecoveryTriggersToPools(full, b.pools, ['onHealed'])[b.poolId].current).toBe(1);
	});

	it('reads the condition from initialised rule data', () => {
		// Initialised rule data carries a Predicate instance, not the raw object.
		const gated = { ...healed, predicate: new Predicate({ self: 'fullHp' }) };

		const notFull = actorWithRecoveries([gated]);
		const a = emptyPool(notFull);
		expect(applyRecoveryTriggersToPools(notFull, a.pools, ['onHealed'])[a.poolId].current).toBe(0);

		const full = actorWithRecoveries([gated], ['self:fullHp']);
		const b = emptyPool(full);
		expect(applyRecoveryTriggersToPools(full, b.pools, ['onHealed'])[b.poolId].current).toBe(1);
	});

	it('treats an empty condition as always true', () => {
		const actor = actorWithRecoveries([{ ...healed, predicate: {} }]);
		const { pools, poolId } = emptyPool(actor);

		expect(applyRecoveryTriggersToPools(actor, pools, ['onHealed'])[poolId].current).toBe(1);
	});

	it('keeps recoveries without a condition as before', () => {
		const actor = actorWithRecoveries([{ trigger: 'safeRest', mode: 'refresh', value: '1' }]);
		const pool = Object.values(buildEffectiveChargePoolMap(actor))[0];
		expect(pool.recoveries).toEqual([{ trigger: 'safeRest', mode: 'refresh', value: '1' }]);

		const { pools, poolId } = emptyPool(actor);
		expect(applyRecoveryTriggersToPools(actor, pools, ['safeRest'])[poolId].current).toBe(3);
	});

	it('stacks two healed recoveries on one pool', () => {
		const actor = actorWithRecoveries([healed, healed]);
		const { pools, poolId } = emptyPool(actor);

		expect(applyRecoveryTriggersToPools(actor, pools, ['onHealed'])[poolId].current).toBe(2);
	});
});

describe('a pool whose maximum only appears later', () => {
	const poolRule = {
		type: 'chargePool',
		id: 'pilfered-rule',
		identifier: 'pilfered-power',
		scope: 'item',
		max: '@dexterity',
		initial: 'max',
	} as MockRule;

	// Stored state from a time when the formula still read zero.
	const storedAtZero = {
		nimble: {
			chargePools: {
				'pilfered-power': {
					id: 'pilfered-power',
					identifier: 'pilfered-power',
					scope: 'item',
					sourceItemId: 'item-1',
					sourceItemName: 'Pilfered Power',
					label: 'Pilfered Power',
					current: 0,
					max: 0,
					dieSize: null,
					recoveries: [],
				},
			},
		},
	};

	it('fills once the maximum becomes real', () => {
		const actor = createMockActor(
			[
				createMockItem(
					'item-1',
					'Pilfered Power',
					[poolRule],
					foundry.utils.deepClone(storedAtZero),
				),
			],
			{ dexterity: 3 },
		);

		const pool = Object.values(buildEffectiveChargePoolMap(actor))[0];

		expect(pool.max).toBe(3);
		expect(pool.current).toBe(3);
	});

	it('leaves a pool that was spent down to zero alone', () => {
		const spent = foundry.utils.deepClone(storedAtZero);
		spent.nimble.chargePools['pilfered-power'].max = 3;

		const actor = createMockActor([createMockItem('item-1', 'Pilfered Power', [poolRule], spent)], {
			dexterity: 3,
		});

		const pool = Object.values(buildEffectiveChargePoolMap(actor))[0];

		expect(pool.max).toBe(3);
		expect(pool.current).toBe(0);
	});

	it('does not re-seed a spent pool when its maximum returns', () => {
		// Seeded while the maximum was real, spent down to nothing, then the
		// maximum resolved to zero for a while and came back.
		const spentThenLapsed = {
			nimble: {
				chargePools: {
					'pilfered-power': {
						...storedAtZero.nimble.chargePools['pilfered-power'],
						seeded: true,
					},
				},
			},
		};

		const actor = createMockActor(
			[createMockItem('item-1', 'Pilfered Power', [poolRule], spentThenLapsed)],
			{ dexterity: 3 },
		);

		const pool = Object.values(buildEffectiveChargePoolMap(actor))[0];

		expect(pool.max).toBe(3);
		expect(pool.current).toBe(0);
	});

	it('writes a pool whose only change is the seeded marker', () => {
		const spent = foundry.utils.deepClone(storedAtZero);
		spent.nimble.chargePools['pilfered-power'].max = 3;

		const actor = createMockActor([createMockItem('item-1', 'Pilfered Power', [poolRule], spent)], {
			dexterity: 3,
		});

		const stored = getChargePoolMapFromActor(actor);
		const effective = buildEffectiveChargePoolMap(actor);
		const [storedPool] = Object.values(stored);
		const [effectivePool] = Object.values(effective);

		expect(storedPool.seeded).toBeUndefined();
		expect({ ...storedPool, seeded: effectivePool.seeded }).toEqual(effectivePool);
		expect(areChargePoolMapsEqual(stored, effective)).toBe(false);
	});

	it('records the seeded marker once the maximum is real', () => {
		const actor = createMockActor(
			[
				createMockItem(
					'item-1',
					'Pilfered Power',
					[poolRule],
					foundry.utils.deepClone(storedAtZero),
				),
			],
			{ dexterity: 3 },
		);

		expect(Object.values(buildEffectiveChargePoolMap(actor))[0].seeded).toBe(true);
	});

	it('seeds an empty pool at zero when that is what the rule asks for', () => {
		const actor = createMockActor(
			[
				createMockItem(
					'item-1',
					'Pilfered Power',
					[{ ...poolRule, initial: 'zero' } as MockRule],
					foundry.utils.deepClone(storedAtZero),
				),
			],
			{ dexterity: 3 },
		);

		const pool = Object.values(buildEffectiveChargePoolMap(actor))[0];

		expect(pool.max).toBe(3);
		expect(pool.current).toBe(0);
	});
});

describe('getChargePoolRollData', () => {
	const { flagScope, flagKey } = ChargePoolRuleConfig;

	function storedFlags(pools: Record<string, Record<string, unknown>>) {
		return { [flagScope]: { [flagKey]: pools } };
	}

	it('gives the die face count of an actor-scope pool, keyed by identifier', () => {
		const actor = createMockActor(
			[],
			{},
			storedFlags({
				'actor:combat-dice': { identifier: 'combat-dice', current: 2, max: 3, dieSize: 'd8' },
			}),
		);

		expect(getChargePoolRollData(actor)).toEqual({ 'combat-dice': { faces: 8, current: 2 } });
	});

	it('gives the die face count of an item-scope pool', () => {
		const actor = createMockActor([
			createMockItem(
				'item-1',
				'Feature',
				[],
				storedFlags({ 'mana-dice': { current: 1, max: 2, dieSize: 'd10' } }),
			),
		]);

		expect(getChargePoolRollData(actor)).toEqual({ 'mana-dice': { faces: 10, current: 1 } });
	});

	it('gives the charges, and no faces, of a pool with no die', () => {
		const actor = createMockActor(
			[createMockItem('item-1', 'Feature', [], storedFlags({ uses: { current: 1, max: 1 } }))],
			{},
			storedFlags({
				'actor:charges': { identifier: 'charges', current: 3, max: 5, dieSize: null },
			}),
		);

		expect(getChargePoolRollData(actor)).toEqual({ uses: { current: 1 }, charges: { current: 3 } });
	});

	it('lets a formula read the charges of a pool, and 0 for a pool the actor does not have', () => {
		const actor = createMockActor(
			[],
			{},
			storedFlags({
				'actor:thunder': { identifier: 'thunder', current: 2, max: 99, dieSize: null },
			}),
		);
		const rollData = { pools: getChargePoolRollData(actor) };

		expect(withDiceCountsWorkedOut('(@pools.thunder.current)d4', rollData)).toBe('2d4');
		expect(withDiceCountsWorkedOut('(@pools.storm.current)d4', rollData)).toBe('0d4');
		expect(formulaValue('@pools.thunder.current + @pools.storm.current', rollData)).toBe(2);
	});

	it('reads the rule die size of a pool nothing stored yet, and never resolves pool formulas', () => {
		const actor = createMockActor(
			[
				createMockItem('item-1', 'Feature', [
					{ type: 'chargePool', identifier: 'combat-dice', max: '@level', dieSize: 'd6' },
					{ type: 'modifyPool', poolType: 'charge', poolIdentifier: 'combat-dice', dieSize: 'd8' },
				]),
			],
			{ level: 3 },
		);

		expect(getChargePoolRollData(actor)).toEqual({ 'combat-dice': { faces: 8 } });
		expect(actor.getRollData).not.toHaveBeenCalled();
	});

	it('reads a die size that a modifyPool rule changed once sync stores it', () => {
		const rules: MockRule[] = [
			{
				type: 'chargePool',
				identifier: 'combat-dice',
				scope: 'actor',
				max: '3',
				dieSize: 'd6',
			},
			{ type: 'modifyPool', poolType: 'charge', poolIdentifier: 'combat-dice', dieSize: 'd8' },
		];
		const staleFlags = storedFlags({
			'actor:combat-dice': { identifier: 'combat-dice', current: 3, max: 3, dieSize: 'd6' },
		});
		const stale = createMockActor([createMockItem('item-1', 'Feature', rules)], {}, staleFlags);

		const synced = buildEffectiveChargePoolMap(stale);
		expect(synced['actor:combat-dice'].dieSize).toBe('d8');

		const stored = createMockActor(
			[createMockItem('item-1', 'Feature', rules)],
			{},
			storedFlags(synced as unknown as Record<string, Record<string, unknown>>),
		);

		expect(getChargePoolRollData(stale)).toEqual({ 'combat-dice': { faces: 6, current: 3 } });
		expect(getChargePoolRollData(stored)).toEqual({ 'combat-dice': { faces: 8, current: 3 } });
	});

	/** A d6 dice pool with a max from @level, and three modifyPool rules: d12 fails, d10 and d8 apply. */
	function createJudgmentDicePoolActor() {
		const judgment = (dieSize: string, appliesTo: () => boolean, priority: number) =>
			({
				type: 'modifyPool',
				poolType: 'dice',
				poolIdentifier: 'judgment',
				dieSize,
				priority,
				appliesTo,
			}) as unknown as MockRule;
		return createMockActor(
			[
				createMockItem('item-1', 'Radiant Judgment', [
					{ type: 'dicePool', identifier: 'judgment', max: '@level', dieSize: 'd6' } as MockRule,
					judgment('d12', () => false, 3),
					judgment('d10', () => true, 2),
					judgment('d8', () => true, 1),
				]),
			],
			{ level: 5 },
		);
	}

	it('gives the die size of a dice pool with its modifyPool changes', () => {
		const actor = createJudgmentDicePoolActor();

		expect(getChargePoolRollData(actor)).toEqual({ judgment: { faces: 10 } });
	});

	it('never resolves the max of a dice pool', () => {
		const actor = createJudgmentDicePoolActor();

		getChargePoolRollData(actor);

		expect(actor.getRollData).not.toHaveBeenCalled();
	});

	it('gives the charge pool when a dice pool has the same identifier', () => {
		const actor = createMockActor([
			createMockItem('item-1', 'Feature', [
				{ type: 'dicePool', identifier: 'judgment', max: '2', dieSize: 'd6' } as MockRule,
				{ type: 'chargePool', identifier: 'judgment', max: '2', dieSize: 'd12' },
			]),
		]);

		expect(getChargePoolRollData(actor)).toEqual({ judgment: { faces: 12 } });
	});
});

describe('resolveFormulaToInteger', () => {
	it('warns the owner of the pool rule about an unknown reference', async () => {
		vi.mocked(ui.notifications.warn).mockClear();
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const actor = { name: 'Hero', getRollData: () => ({ level: 2 }) };
		const owner = { item: { name: 'Lay on Hands', isOwner: true }, rule: 'Pool' };
		resolveFormulaToInteger(actor as never, '@levl * 5', owner);
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(vi.mocked(ui.notifications.warn).mock.calls.map((call) => call[0])).toEqual([
			'Lay on Hands: the Pool rule formula uses @levl, which Hero does not have. Nimble counts it as 0.',
		]);
		vi.restoreAllMocks();
	});
});

describe('the charge pool of an Unusable item', () => {
	const { flagScope, flagKey } = ChargePoolRuleConfig;
	const refresh = { trigger: 'safeRest', mode: 'refresh', value: '1' };

	/** A staff whose pool rule now gives `max`, with 1 of its 3 stored charges left. */
	function heroWithStaff(max: string, label?: string) {
		const staff = {
			...createMockItem(
				'staff',
				'Staff',
				[
					{
						type: 'chargePool',
						id: 'charges-rule',
						identifier: 'charges',
						label,
						scope: 'item',
						max,
						initial: 'max',
						recoveries: [refresh],
					} as MockRule,
				],
				{
					[flagScope]: {
						[flagKey]: { charges: { current: 1, max: 3, seeded: true, recoveries: [refresh] } },
					},
				},
			),
			type: 'object',
			system: { objectType: 'weapon' },
		};
		return createMockActor([staff]);
	}

	/** As the actor's preparation marks an item that the Form does not keep. */
	function markUnusable(actor: MockActor, itemId: string) {
		(actor.items.get(itemId) as unknown as MockItem).unusable = UNUSABLE_REASON;
	}

	it('keeps its stored charges and maximum while the item is Unusable', () => {
		const actor = heroWithStaff('5');
		markUnusable(actor, 'staff');

		expect(buildEffectiveChargePoolMap(actor).charges).toMatchObject({ current: 1, max: 3 });
	});

	it('keeps the label that its rule gives while the item is Unusable', () => {
		const actor = heroWithStaff('3', 'Staff charges');
		markUnusable(actor, 'staff');

		expect(buildEffectiveChargePoolMap(actor).charges.label).toBe('Staff charges');
	});

	it('follows its rule again when the item is usable', () => {
		const actor = heroWithStaff('5');

		expect(buildEffectiveChargePoolMap(actor).charges).toMatchObject({ current: 1, max: 5 });
	});

	it('is kept while its rule does not apply in the Form', () => {
		const actor = heroWithStaff('3');
		const [staff] = actor.items.contents as unknown as MockItem[];
		const [rule] = staff.rules.values();
		rule.appliesTo = () => false;

		expect(buildEffectiveChargePoolMap(actor).charges).toBeUndefined();

		markUnusable(actor, 'staff');
		expect(buildEffectiveChargePoolMap(actor).charges).toMatchObject({ current: 1, max: 3 });
	});

	it('gets its charges back on a rest in the Form', () => {
		const actor = heroWithStaff('3');
		markUnusable(actor, 'staff');

		const rested = applyRecoveryTriggersToPools(actor, buildEffectiveChargePoolMap(actor), [
			'safeRest',
		]);

		expect(rested.charges).toMatchObject({ current: 3, max: 3 });
	});

	it('keeps the maximum that an Unusable item gives a usable pool, but adds none of its recoveries', () => {
		const actor = createMockActor([
			createMockItem('mana', 'Mana', [
				{
					type: 'chargePool',
					id: 'mana-rule',
					identifier: 'mana',
					scope: 'item',
					max: '3',
				} as MockRule,
			]),
			{
				...createMockItem('boon', 'Deep Well', [
					{
						type: 'modifyPool',
						id: 'mod',
						poolType: 'charge',
						poolIdentifier: 'mana',
						maxDelta: '+2',
						addRefills: [{ trigger: 'encounterStart', mode: 'add', value: '1' }],
					} as MockRule,
				]),
				type: 'boon',
			} as MockItem,
		]);

		expect(buildEffectiveChargePoolMap(actor).mana.recoveries).toHaveLength(1);

		markUnusable(actor, 'boon');
		expect(buildEffectiveChargePoolMap(actor).mana).toMatchObject({ max: 5, recoveries: [] });
	});
});
