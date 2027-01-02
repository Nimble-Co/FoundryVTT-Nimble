import { SYSTEM_ID } from '#system';
import {
	consumeOnResolvedItemUse,
	validateItemChargeConsumption,
} from '#utils/chargePool/chargePoolConsume.js';
import { previewRecovery } from '#utils/chargePool/chargePoolPreview.js';
import {
	adjustPool,
	applyEncounterRecovery,
	applyRecoveryToActorIfEligible,
	applyRestRecovery,
} from '#utils/chargePool/chargePoolRecover.js';
import { ChargePoolRuleConfig } from '#utils/chargePool/chargePoolRuleConfig.js';
import { getPoolsForItem, syncActorPools } from '#utils/chargePool/chargePoolSync.js';
import {
	buildEffectiveChargePoolMap,
	itemOffersFreeUse,
	temporaryUseSources,
} from '#utils/chargePool/helpers.js';
import type { CharacterActorLike } from '#utils/chargePool/types.js';
import { heroWithItem, ruleItem } from '../../../../tests/fixtures/pools.js';

type MockRule = {
	type: string;
	disabled?: boolean;
	id?: string;
	identifier?: string;
	label?: string;
	scope?: string;
	max?: string;
	dieSize?: string | null;
	maxDelta?: string | null;
	initial?: string;
	hidden?: boolean;
	recoveries?: unknown;
	poolIdentifier?: string;
	poolType?: string;
	poolScope?: string;
	cost?: string;
	costMode?: string;
	maxCost?: string;
	allowFree?: boolean;
};

type MockItem = {
	id: string;
	name: string;
	actor: MockActor;
	rules: Map<string, MockRule>;
	flags: Record<string, Record<string, unknown>>;
	update: (changes: Record<string, unknown>) => Promise<unknown>;
};

type MockActor = {
	type: 'character';
	items: {
		contents: MockItem[];
		get: (id: string) => MockItem | undefined;
	};
	flags: {
		nimble: {
			chargePools: Record<string, unknown>;
		};
	};
	getRollData: () => Record<string, unknown>;
	getFlag: (scope: string, key: string) => unknown;
	update: ReturnType<typeof vi.fn>;
};

function applyChargePoolUpdatePayload(
	existingPools: Record<string, unknown>,
	payload: unknown,
): Record<string, unknown> {
	if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
		return existingPools;
	}

	const nextPools = { ...existingPools };
	for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
		if (value instanceof foundry.data.operators.ForcedDeletion) {
			delete nextPools[key];
			continue;
		}
		nextPools[key] = value;
	}

	return nextPools;
}

function createMockItem(
	sourceItem: {
		id: string;
		name: string;
		rules: MockRule[];
		itemFlags?: Record<string, Record<string, unknown>>;
	},
	actorRef: { current: MockActor },
): MockItem {
	const itemFlags = sourceItem.itemFlags ?? { nimble: { chargePools: {} } };
	const mockItem: MockItem = {
		id: sourceItem.id,
		name: sourceItem.name,
		actor: actorRef.current,
		rules: new Map(sourceItem.rules.map((rule, index) => [String(index), rule])),
		flags: itemFlags,
		update: vi.fn(async (changes: Record<string, unknown>) => {
			const pools = (changes as Record<string, unknown>)['flags.nimble.chargePools'];
			const existingPools = itemFlags.nimble.chargePools as Record<string, unknown>;
			itemFlags.nimble.chargePools = applyChargePoolUpdatePayload(existingPools, pools);
			return {} as Actor.Implementation;
		}),
	};
	return mockItem;
}

function createMockActor(params: {
	rollData?: Record<string, unknown>;
	items: Array<{
		id: string;
		name: string;
		rules: MockRule[];
		itemFlags?: Record<string, Record<string, unknown>>;
	}>;
	chargePools?: Record<string, unknown>;
}): MockActor {
	const actorFlags = {
		nimble: {
			chargePools: params.chargePools ?? {},
		},
	};

	const actor: MockActor = {
		type: 'character' as const,
		items: {
			contents: [],
			get: (id: string) => actor.items.contents.find((i) => i.id === id),
		},
		flags: actorFlags,
		getRollData: () => params.rollData ?? {},
		getFlag: (scope: string, key: string) => {
			if (scope !== ChargePoolRuleConfig.flagScope || key !== ChargePoolRuleConfig.flagKey) {
				return undefined;
			}
			return actor.flags.nimble.chargePools;
		},
		update: vi.fn(async (changes: Record<string, unknown>) => {
			const nextPools =
				foundry.utils.getProperty(changes, ChargePoolRuleConfig.flagPath) ??
				(changes[ChargePoolRuleConfig.flagPath] as unknown);
			const existingPools = actor.flags.nimble.chargePools as Record<string, unknown>;
			actor.flags.nimble.chargePools = applyChargePoolUpdatePayload(existingPools, nextPools);
			return actor as unknown as Actor.Implementation;
		}),
	};

	const actorRef = { current: actor };
	actor.items.contents = params.items.map((item) => createMockItem(item, actorRef));

	return actor;
}

describe('ChargePoolService', () => {
	it('confirms only missing charges, spends the rest and refuses a newly depleted pool', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'companion',
					name: 'Companion attack',
					rules: [
						{
							type: 'chargePool',
							id: 'uses',
							identifier: 'uses',
							scope: 'item',
							max: '1',
							initial: 'max',
						},
						{
							type: 'chargePool',
							id: 'shared',
							identifier: 'shared',
							scope: 'actor',
							max: '1',
							initial: 'max',
						},
						{
							type: 'chargeConsumer',
							id: 'use',
							poolIdentifier: 'uses',
							poolScope: 'item',
							cost: '1',
						},
						{
							type: 'chargeConsumer',
							id: 'pay',
							poolIdentifier: 'shared',
							poolScope: 'actor',
							cost: '2',
						},
					],
				},
			],
		});
		const item = actor.items.contents[0] as unknown as Item.Implementation;
		const { shortfalls } = validateItemChargeConsumption(item);
		expect(shortfalls).toMatchObject([{ required: 2, available: 1 }]);
		const approval = { confirmedShortfalls: shortfalls };
		expect(validateItemChargeConsumption(item, approval).ok).toBe(true);
		const spent = await consumeOnResolvedItemUse(item, approval);
		expect(spent.consumption?.map((entry) => entry.change)).toEqual([-1, -1]);
		expect((await consumeOnResolvedItemUse(item, approval)).ok).toBe(false);
		const again = validateItemChargeConsumption(item);
		expect(again.shortfalls).toHaveLength(2);
		expect(
			(await consumeOnResolvedItemUse(item, { confirmedShortfalls: again.shortfalls })).ok,
		).toBe(true);
		expect(validateItemChargeConsumption(item).ok).toBe(false);
	});

	it('mock correctly stores item flags', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'test-item',
					name: 'Test Item',
					rules: [],
					itemFlags: {
						nimble: {
							chargePools: {
								'test-pool': { current: 5, max: 10, recoveries: [] },
							},
						},
					},
				},
			],
		});

		const item = actor.items.contents[0];
		expect(item.flags.nimble.chargePools).toBeDefined();
		expect((item.flags.nimble.chargePools as Record<string, unknown>)['test-pool']).toBeDefined();
		expect(
			(
				(item.flags.nimble.chargePools as Record<string, unknown>)['test-pool'] as Record<
					string,
					unknown
				>
			).current,
		).toBe(5);

		const newPools = { 'test-pool': { current: 10, max: 10, recoveries: [] } };
		await item.update({
			'flags.nimble.chargePools': newPools,
		} as unknown as Record<string, unknown>);

		expect(item.update).toHaveBeenCalled();
		expect(
			(
				(item.flags.nimble.chargePools as Record<string, unknown>)['test-pool'] as Record<
					string,
					unknown
				>
			).current,
		).toBe(10);
	});

	it('blocks activation when pool has insufficient charges', () => {
		const actor = createMockActor({
			items: [
				{
					id: 'item-1',
					name: 'Wand',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'wand',
							scope: 'item',
							max: '2',
							initial: 'max',
						},
						{
							type: 'chargeConsumer',
							id: 'consume-rule',
							poolIdentifier: 'wand',
							poolScope: 'item',
							cost: '3',
						},
					],
					itemFlags: {
						nimble: {
							chargePools: {
								wand: {
									current: 2,
									max: 2,
									recoveries: [],
								},
							},
						},
					},
				},
			],
		});

		const item = actor.items.contents[0];
		const validation = validateItemChargeConsumption(item as unknown as Item.Implementation);

		expect(validation.ok).toBe(false);
		expect(validation.failure?.code).toBe('insufficientCharges');
		expect(validation.failure?.available).toBe(2);
		expect(validation.failure?.required).toBe(3);
	});

	function itemWithVariableConsumer(
		poolOverrides: Partial<MockRule>,
		consumerOverrides: Partial<MockRule>,
	) {
		const actor = createMockActor({
			items: [
				{
					id: 'item-1',
					name: 'Wand',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'wand',
							scope: 'item',
							max: '5',
							initial: 'max',
							...poolOverrides,
						},
						{
							type: 'chargeConsumer',
							id: 'variable-rule',
							poolIdentifier: 'wand',
							poolScope: 'item',
							costMode: 'variable',
							cost: '1',
							...consumerOverrides,
						},
					],
					itemFlags: {
						nimble: {
							chargePools: {
								wand: { current: 5, max: 5, recoveries: [] },
							},
						},
					},
				},
			],
		});

		return actor.items.contents[0] as unknown as Item.Implementation;
	}

	it('blocks activation when a variable consumer sits on a hidden pool', () => {
		// A hidden pool has no stepper to prompt with, so the spend could never be
		// asked for: the item would post a card that spent nothing.
		const validation = validateItemChargeConsumption(
			itemWithVariableConsumer({ hidden: true }, {}),
		);

		expect(validation.ok).toBe(false);
		expect(validation.failure?.code).toBe('unofferableSpend');
		expect(validation.failure?.poolIdentifier).toBe('wand');
	});

	it('blocks activation when a variable maximum falls below its minimum', () => {
		const validation = validateItemChargeConsumption(
			itemWithVariableConsumer({}, { cost: '3', maxCost: '2' }),
		);

		expect(validation.ok).toBe(false);
		expect(validation.failure?.code).toBe('unofferableSpend');
		expect(validation.failure?.required).toBe(3);
	});

	it('blocks activation when a variable consumer sits on a spell', () => {
		// A spell is routed to the upcast window, which asks about tier and has no
		// stepper to prompt for an amount.
		const item = itemWithVariableConsumer({}, {});
		(item as unknown as { type: string }).type = 'spell';

		const validation = validateItemChargeConsumption(item);

		expect(validation.ok).toBe(false);
		expect(validation.failure?.code).toBe('unofferableSpend');
	});

	it('allows a variable consumer with a blank maximum on a visible pool', () => {
		expect(validateItemChargeConsumption(itemWithVariableConsumer({}, {})).ok).toBe(true);
	});

	it('blocks activation when the fixed and variable costs together exceed the pool', () => {
		// Each consumer fits on its own, so only the per-pool total catches this.
		const actor = createMockActor({
			items: [
				{
					id: 'item-1',
					name: 'Wand',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'wand',
							scope: 'item',
							max: '3',
							initial: 'max',
						},
						{
							type: 'chargeConsumer',
							id: 'consume-rule',
							poolIdentifier: 'wand',
							poolScope: 'item',
							cost: '2',
						},
						{
							type: 'chargeConsumer',
							id: 'variable-rule',
							poolIdentifier: 'wand',
							poolScope: 'item',
							costMode: 'variable',
							cost: '2',
						},
					],
					itemFlags: {
						nimble: {
							chargePools: {
								wand: {
									current: 3,
									max: 3,
									recoveries: [],
								},
							},
						},
					},
				},
			],
		});

		const item = actor.items.contents[0];
		const validation = validateItemChargeConsumption(item as unknown as Item.Implementation);

		expect(validation.ok).toBe(false);
		expect(validation.failure?.code).toBe('insufficientCharges');
		expect(validation.failure?.available).toBe(3);
		expect(validation.failure?.required).toBe(4);
	});

	it('does not consume charges when the item has a chargePool rule but no chargeConsumer rule', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'item-1',
					name: 'Wand',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'wand',
							scope: 'item',
							max: '3',
							initial: 'max',
						},
					],
					itemFlags: {
						nimble: {
							chargePools: {
								wand: {
									current: 3,
									max: 3,
									recoveries: [],
								},
							},
						},
					},
				},
			],
		});

		const item = actor.items.contents[0];
		const validation = validateItemChargeConsumption(item as unknown as Item.Implementation);
		expect(validation.ok).toBe(true);

		const result = await consumeOnResolvedItemUse(item as unknown as Item.Implementation, {
			isMiss: false,
			isCritical: false,
		});

		expect(result.ok).toBe(true);
		expect(result.consumption).toEqual([]);
		expect(
			((item.flags.nimble.chargePools as Record<string, unknown>).wand as Record<string, unknown>)
				.current,
		).toBe(3);
	});

	it('gives a crit or kill refill on a crit, once, and nothing on a plain hit', async () => {
		const recoveries = [
			{ trigger: 'onCritOrKill', mode: 'add', value: '1' },
			{ trigger: 'onEnemyKill', mode: 'add', value: '1' },
		];
		const makeActor = () =>
			createMockActor({
				items: [
					{
						id: 'feature-1',
						name: 'Beast of the Pack',
						rules: [
							{
								type: 'chargePool',
								id: 'pool-rule',
								identifier: 'thunder',
								scope: 'actor',
								max: '99',
								initial: 'zero',
								recoveries,
							},
						],
					},
				],
				chargePools: {
					'actor:thunder': {
						id: 'actor:thunder',
						identifier: 'thunder',
						scope: 'actor',
						sourceItemId: 'feature-1',
						sourceItemName: 'Beast of the Pack',
						label: 'Thunderfang',
						current: 0,
						max: 99,
						recoveries,
					},
				},
			});
		const thunder = (actor: ReturnType<typeof makeActor>) =>
			foundry.utils.getProperty(
				actor.flags,
				`${ChargePoolRuleConfig.flagScope}.${ChargePoolRuleConfig.flagKey}.actor:thunder.current`,
			);

		const crit = makeActor();
		const critUse = await consumeOnResolvedItemUse(
			crit.items.contents[0] as unknown as Item.Implementation,
			{ isMiss: false, isCritical: true },
		);
		expect(thunder(crit)).toBe(1);
		expect(critUse.recoveryGiven).toEqual([
			{ poolId: 'actor:thunder', trigger: 'onCritOrKill', change: 1 },
		]);

		const hit = makeActor();
		await consumeOnResolvedItemUse(hit.items.contents[0] as unknown as Item.Implementation, {
			isMiss: false,
			isCritical: false,
		});
		expect(thunder(hit)).toBe(0);
	});

	it('spends charges on resolved use and applies onHit/onCriticalHit recoveries', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'feature-1',
					name: 'Thrill of the Hunt',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'thoth',
							scope: 'actor',
							max: '5',
							initial: 'max',
							recoveries: [
								{ trigger: 'onHit', mode: 'add', value: '1' },
								{ trigger: 'onCriticalHit', mode: 'add', value: '2' },
							],
						},
						{
							type: 'chargeConsumer',
							id: 'consume-rule',
							poolIdentifier: 'thoth',
							poolScope: 'actor',
							cost: '1',
						},
					],
				},
			],
			chargePools: {
				'actor:thoth': {
					id: 'actor:thoth',
					identifier: 'thoth',
					scope: 'actor',
					sourceItemId: 'feature-1',
					sourceItemName: 'Thrill of the Hunt',
					label: 'Thrill of the Hunt',
					current: 2,
					max: 5,
					recoveries: [
						{ trigger: 'onHit', mode: 'add', value: '1' },
						{ trigger: 'onCriticalHit', mode: 'add', value: '2' },
					],
				},
			},
		});

		const item = actor.items.contents[0];
		const result = await consumeOnResolvedItemUse(item as unknown as Item.Implementation, {
			isMiss: false,
			isCritical: true,
		});

		expect(result.ok).toBe(true);
		expect(result.consumption).toEqual([
			{
				poolId: 'actor:thoth',
				poolLabel: 'Thrill of the Hunt',
				previousValue: 2,
				currentValue: 1,
				maxValue: 5,
				change: -1,
				recovery: {
					trigger: 'onCriticalHit',
					previousValue: 1,
					newValue: 4,
				},
			},
		]);
		expect(result.recoveryGiven).toEqual([
			{ poolId: 'actor:thoth', trigger: 'onHit', change: 1 },
			{ poolId: 'actor:thoth', trigger: 'onCriticalHit', change: 2 },
		]);
		expect(actor.update).toHaveBeenCalled();
		expect(
			foundry.utils.getProperty(
				actor.flags,
				`${ChargePoolRuleConfig.flagScope}.${ChargePoolRuleConfig.flagKey}.actor:thoth.current`,
			),
		).toBe(4);
	});

	it('includes recovery-only pool changes in chat consumption details', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'feature-2',
					name: 'Critical Battery',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-focus',
							identifier: 'focus',
							scope: 'actor',
							max: '3',
							initial: 'max',
							recoveries: [],
						},
						{
							type: 'chargePool',
							id: 'pool-surge',
							identifier: 'surge',
							scope: 'actor',
							max: '3',
							initial: 'zero',
							recoveries: [{ trigger: 'onCriticalHit', mode: 'add', value: '1' }],
						},
						{
							type: 'chargeConsumer',
							id: 'consume-focus',
							poolIdentifier: 'focus',
							poolScope: 'actor',
							cost: '1',
						},
					],
				},
			],
			chargePools: {
				'actor:focus': {
					id: 'actor:focus',
					identifier: 'focus',
					scope: 'actor',
					sourceItemId: 'feature-2',
					sourceItemName: 'Critical Battery',
					label: 'Critical Battery',
					current: 2,
					max: 3,
					recoveries: [],
				},
				'actor:surge': {
					id: 'actor:surge',
					identifier: 'surge',
					scope: 'actor',
					sourceItemId: 'feature-2',
					sourceItemName: 'Critical Battery',
					label: 'Critical Battery',
					current: 0,
					max: 3,
					recoveries: [{ trigger: 'onCriticalHit', mode: 'add', value: '1' }],
				},
			},
		});

		const item = actor.items.contents[0];
		const result = await consumeOnResolvedItemUse(item as unknown as Item.Implementation, {
			isMiss: false,
			isCritical: true,
		});

		expect(result.ok).toBe(true);
		expect(result.consumption).toEqual([
			{
				poolId: 'actor:focus',
				poolLabel: 'Critical Battery',
				previousValue: 2,
				currentValue: 1,
				maxValue: 3,
				change: -1,
			},
			{
				poolId: 'actor:surge',
				poolLabel: 'Critical Battery',
				previousValue: 0,
				currentValue: 0,
				maxValue: 3,
				change: 0,
				recovery: {
					trigger: 'onCriticalHit',
					previousValue: 0,
					newValue: 1,
				},
			},
		]);
		expect(
			foundry.utils.getProperty(
				actor.flags,
				`${ChargePoolRuleConfig.flagScope}.${ChargePoolRuleConfig.flagKey}.actor:surge.current`,
			),
		).toBe(1);
	});

	it('applies safe rest recovery with refresh mode to item-scoped pool', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'wand-1',
					name: 'Wand of Light',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'wand-light',
							scope: 'item',
							max: '4',
							initial: 'max',
							recoveries: [{ trigger: 'safeRest', mode: 'refresh', value: '0' }],
						},
					],
					itemFlags: {
						nimble: {
							chargePools: {
								'wand-light': {
									current: 1,
									max: 4,
									recoveries: [{ trigger: 'safeRest', mode: 'refresh', value: '0' }],
								},
							},
						},
					},
				},
			],
		});

		const item = actor.items.contents[0];
		await applyRestRecovery(actor as unknown as Actor.Implementation, 'safe');

		expect(item.update).toHaveBeenCalled();
		const updatedPool = (item.flags.nimble.chargePools as Record<string, unknown>)[
			'wand-light'
		] as Record<string, unknown>;
		expect(updatedPool).toBeDefined();
		expect(updatedPool.current).toBe(4);
	});

	it('stores item-scoped pool charges on the item itself', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'potion-1',
					name: 'Potion of Healing',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'healing',
							scope: 'item',
							max: '1',
							initial: 'max',
						},
						{
							type: 'chargeConsumer',
							id: 'consume-rule',
							poolIdentifier: 'healing',
							poolScope: 'item',
							cost: '1',
						},
					],
					itemFlags: {
						nimble: {
							chargePools: {
								healing: {
									current: 1,
									max: 1,
									recoveries: [],
								},
							},
						},
					},
				},
			],
		});

		const item = actor.items.contents[0];
		const beforePool = (item.flags.nimble.chargePools as Record<string, unknown>).healing;
		const result = await consumeOnResolvedItemUse(item as unknown as Item.Implementation);

		expect(result.ok).toBe(true);
		expect(item.update).toHaveBeenCalled();
		const afterPool = (item.flags.nimble.chargePools as Record<string, unknown>).healing;
		expect(beforePool).toBeDefined();
		expect(afterPool).toBeDefined();
	});

	it('items with the same pool identifier on one actor keep their own pools', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'potion-1',
					name: 'Potion of Healing',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'healing',
							scope: 'item',
							max: '1',
							initial: 'max',
						},
						{
							type: 'chargeConsumer',
							id: 'consume-rule',
							poolIdentifier: 'healing',
							poolScope: 'item',
							cost: '1',
						},
					],
					itemFlags: {
						nimble: {
							chargePools: {
								healing: {
									current: 1,
									max: 1,
									recoveries: [],
								},
							},
						},
					},
				},
				{
					id: 'potion-2',
					name: 'Potion of Healing',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'healing',
							scope: 'item',
							max: '1',
							initial: 'max',
						},
						{
							type: 'chargeConsumer',
							id: 'consume-rule',
							poolIdentifier: 'healing',
							poolScope: 'item',
							cost: '1',
						},
					],
					itemFlags: {
						nimble: {
							chargePools: {
								healing: {
									current: 0,
									max: 1,
									recoveries: [],
								},
							},
						},
					},
				},
			],
		});

		const potion1 = actor.items.contents[0];
		const potion2 = actor.items.contents[1];

		const validation1 = validateItemChargeConsumption(potion1 as unknown as Item.Implementation);
		const validation2 = validateItemChargeConsumption(potion2 as unknown as Item.Implementation);

		expect(validation1.ok).toBe(true);
		expect(validation2.ok).toBe(false);
		expect(validation2.failure?.code).toBe('insufficientCharges');
	});

	it('adjusts item-scoped pool with clamp to max', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'item-1',
					name: 'Test Item',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'test',
							scope: 'item',
							max: '3',
							initial: 'max',
						},
					],
					itemFlags: {
						nimble: {
							chargePools: {
								test: {
									current: 1,
									max: 3,
									recoveries: [],
								},
							},
						},
					},
				},
			],
		});

		const item = actor.items.contents[0];
		const adjusted = await adjustPool(actor as unknown as Actor.Implementation, 'test', 'set', 10);

		expect(adjusted).toBe(true);
		expect(item.update).toHaveBeenCalled();
		const updatedPool = (item.flags.nimble.chargePools as Record<string, unknown>).test as Record<
			string,
			unknown
		>;
		expect(updatedPool).toBeDefined();
		expect(updatedPool.current).toBe(3);
	});

	it('applies encounterStart recovery with refresh mode', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'ability-1',
					name: 'Rage',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'rage',
							scope: 'item',
							max: '3',
							initial: 'max',
							recoveries: [{ trigger: 'encounterStart', mode: 'refresh', value: '0' }],
						},
					],
					itemFlags: {
						nimble: {
							chargePools: {
								rage: {
									current: 0,
									max: 3,
									recoveries: [{ trigger: 'encounterStart', mode: 'refresh', value: '0' }],
								},
							},
						},
					},
				},
			],
		});

		const item = actor.items.contents[0];
		await applyEncounterRecovery(actor as unknown as Actor.Implementation, 'encounterStart');

		expect(item.update).toHaveBeenCalled();
		const updatedPool = (item.flags.nimble.chargePools as Record<string, unknown>).rage as Record<
			string,
			unknown
		>;
		expect(updatedPool).toBeDefined();
		expect(updatedPool.current).toBe(3);
	});

	it('applies encounterEnd recovery with set mode', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'ability-1',
					name: 'Second Wind',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'secondwind',
							scope: 'item',
							max: '1',
							initial: 'max',
							recoveries: [{ trigger: 'encounterEnd', mode: 'set', value: '1' }],
						},
					],
					itemFlags: {
						nimble: {
							chargePools: {
								secondwind: {
									current: 0,
									max: 1,
									recoveries: [{ trigger: 'encounterEnd', mode: 'set', value: '1' }],
								},
							},
						},
					},
				},
			],
		});

		const item = actor.items.contents[0];
		await applyEncounterRecovery(actor as unknown as Actor.Implementation, 'encounterEnd');

		expect(item.update).toHaveBeenCalled();
		const updatedPool = (item.flags.nimble.chargePools as Record<string, unknown>)
			.secondwind as Record<string, unknown>;
		expect(updatedPool).toBeDefined();
		expect(updatedPool.current).toBe(1);
	});

	it('applies encounterEnd recovery with set 0 to reset pool to empty (Thrill of the Hunt pattern)', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'hunter-1',
					name: 'Hunter: Thrill of the Hunt',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'thrill',
							scope: 'item',
							max: '3',
							initial: 'max',
							recoveries: [{ trigger: 'encounterEnd', mode: 'set', value: '0' }],
						},
					],
					itemFlags: {
						nimble: {
							chargePools: {
								thrill: {
									current: 2,
									max: 3,
									recoveries: [{ trigger: 'encounterEnd', mode: 'set', value: '0' }],
								},
							},
						},
					},
				},
			],
		});

		const item = actor.items.contents[0];
		await applyEncounterRecovery(actor as unknown as Actor.Implementation, 'encounterEnd');

		expect(item.update).toHaveBeenCalled();
		const updatedPool = (item.flags.nimble.chargePools as Record<string, unknown>).thrill as Record<
			string,
			unknown
		>;
		expect(updatedPool).toBeDefined();
		expect(updatedPool.current).toBe(0);
	});

	it('applies encounterStart recovery with add mode', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'ability-1',
					name: 'Battle Master',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'maneuvers',
							scope: 'actor',
							max: '4',
							initial: 'max',
							recoveries: [{ trigger: 'encounterStart', mode: 'add', value: '2' }],
						},
					],
				},
			],
			chargePools: {
				'actor:maneuvers': {
					id: 'actor:maneuvers',
					identifier: 'maneuvers',
					scope: 'actor',
					sourceItemId: 'ability-1',
					sourceItemName: 'Battle Master',
					label: 'Battle Master',
					current: 1,
					max: 4,
					recoveries: [{ trigger: 'encounterStart', mode: 'add', value: '2' }],
				},
			},
		});

		await applyEncounterRecovery(actor as unknown as Actor.Implementation, 'encounterStart');

		expect(actor.update).toHaveBeenCalled();
		const updatedPool = foundry.utils.getProperty(
			actor.flags,
			`${ChargePoolRuleConfig.flagScope}.${ChargePoolRuleConfig.flagKey}.actor:maneuvers.current`,
		);
		expect(updatedPool).toBe(3);
	});

	it('does not apply encounterEnd recovery when no triggers match', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'ability-1',
					name: 'Rogue Cunning',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'cunning',
							scope: 'item',
							max: '3',
							initial: 'max',
							recoveries: [{ trigger: 'encounterStart', mode: 'refresh', value: '0' }],
						},
					],
					itemFlags: {
						nimble: {
							chargePools: {
								cunning: {
									current: 1,
									max: 3,
									recoveries: [{ trigger: 'encounterStart', mode: 'refresh', value: '0' }],
								},
							},
						},
					},
				},
			],
		});

		const item = actor.items.contents[0];
		await applyEncounterRecovery(actor as unknown as Actor.Implementation, 'encounterEnd');

		expect(item.update).not.toHaveBeenCalled();
		const pool = (item.flags.nimble.chargePools as Record<string, unknown>).cunning as Record<
			string,
			unknown
		>;
		expect(pool.current).toBe(1);
	});

	it('previewRecovery and applyRestRecovery stay aligned for add mode with clamping', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'ability-1',
					name: 'Battle Trance',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'focus',
							scope: 'actor',
							max: '4',
							initial: 'max',
							recoveries: [{ trigger: 'safeRest', mode: 'add', value: '5' }],
						},
					],
				},
			],
			chargePools: {
				'actor:focus': {
					id: 'actor:focus',
					identifier: 'focus',
					scope: 'actor',
					sourceItemId: 'ability-1',
					sourceItemName: 'Battle Trance',
					label: 'Battle Trance',
					current: 3,
					max: 4,
					icon: 'fa-solid fa-bolt',
					recoveries: [{ trigger: 'safeRest', mode: 'add', value: '5' }],
				},
			},
		});

		const preview = previewRecovery(actor as unknown as Actor.Implementation, 'safeRest');
		expect(preview).toEqual([
			{
				poolId: 'actor:focus',
				label: 'Battle Trance',
				icon: 'fa-solid fa-bolt',
				previousValue: 3,
				newValue: 4,
				maxValue: 4,
				recoveredAmount: 1,
			},
		]);

		await applyRestRecovery(actor as unknown as Actor.Implementation, 'safe');
		expect(
			foundry.utils.getProperty(
				actor.flags,
				`${ChargePoolRuleConfig.flagScope}.${ChargePoolRuleConfig.flagKey}.actor:focus.current`,
			),
		).toBe(4);
	});

	it('previewRecovery and applyRestRecovery stay aligned for set mode with clamping', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'ability-2',
					name: 'Arcane Reserve',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'reserve',
							scope: 'actor',
							max: '4',
							initial: 'max',
							recoveries: [{ trigger: 'safeRest', mode: 'set', value: '10' }],
						},
					],
				},
			],
			chargePools: {
				'actor:reserve': {
					id: 'actor:reserve',
					identifier: 'reserve',
					scope: 'actor',
					sourceItemId: 'ability-2',
					sourceItemName: 'Arcane Reserve',
					label: 'Arcane Reserve',
					current: 1,
					max: 4,
					recoveries: [{ trigger: 'safeRest', mode: 'set', value: '10' }],
				},
			},
		});

		const preview = previewRecovery(actor as unknown as Actor.Implementation, 'safeRest');
		expect(preview).toEqual([
			{
				poolId: 'actor:reserve',
				label: 'Arcane Reserve',
				icon: undefined,
				previousValue: 1,
				newValue: 4,
				maxValue: 4,
				recoveredAmount: 3,
			},
		]);

		await applyRestRecovery(actor as unknown as Actor.Implementation, 'safe');
		expect(
			foundry.utils.getProperty(
				actor.flags,
				`${ChargePoolRuleConfig.flagScope}.${ChargePoolRuleConfig.flagKey}.actor:reserve.current`,
			),
		).toBe(4);
	});

	it('removes stale actor-scoped pools when chargePool rules are removed', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'feature-1',
					name: 'Fighter Feature',
					rules: [],
				},
			],
			chargePools: {
				'actor:obsolete': {
					id: 'actor:obsolete',
					identifier: 'obsolete',
					scope: 'actor',
					sourceItemId: 'feature-1',
					sourceItemName: 'Fighter Feature',
					label: 'Fighter Feature',
					current: 1,
					max: 2,
					recoveries: [],
				},
			},
		});

		await syncActorPools(actor as unknown as Actor.Implementation);
		expect(actor.update).toHaveBeenCalled();
		expect(
			foundry.utils.getProperty(
				actor.flags,
				`${ChargePoolRuleConfig.flagScope}.${ChargePoolRuleConfig.flagKey}.actor:obsolete`,
			),
		).toBeUndefined();
	});

	it('removes stale item-scoped pools from item flags when pool rules are removed', async () => {
		const actor = createMockActor({
			items: [
				{
					id: 'item-1',
					name: 'Legacy Wand',
					rules: [],
					itemFlags: {
						nimble: {
							chargePools: {
								legacy: {
									current: 2,
									max: 3,
									recoveries: [],
								},
							},
						},
					},
				},
			],
		});

		const item = actor.items.contents[0];
		await syncActorPools(actor as unknown as Actor.Implementation);
		expect(item.update).toHaveBeenCalled();
		expect((item.flags.nimble.chargePools as Record<string, unknown>).legacy).toBeUndefined();
	});

	it('getPoolsForItem includes source-only pools and uses exact source item id matching', () => {
		const actor = createMockActor({
			items: [
				{
					id: 'item-1',
					name: 'Arcane Focus',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'focus',
							scope: 'item',
							max: '2',
							initial: 'max',
						},
					],
					itemFlags: {
						nimble: {
							chargePools: {
								focus: {
									current: 1,
									max: 2,
									recoveries: [],
								},
							},
						},
					},
				},
				{
					id: 'item-10',
					name: 'Other Focus',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'other-focus',
							scope: 'item',
							max: '2',
							initial: 'max',
						},
					],
					itemFlags: {
						nimble: {
							chargePools: {
								'other-focus': {
									current: 1,
									max: 2,
									recoveries: [],
								},
							},
						},
					},
				},
			],
		});

		const poolsForSource = getPoolsForItem(actor as unknown as Actor.Implementation, 'item-1');
		expect(poolsForSource).toHaveLength(1);
		expect(poolsForSource[0]?.id).toBe('focus');

		const poolsForMissingPrefixId = getPoolsForItem(
			actor as unknown as Actor.Implementation,
			'item-',
		);
		expect(poolsForMissingPrefixId).toEqual([]);
	});

	describe('dieSize', () => {
		it('defaults to null when the rule does not declare one', async () => {
			const actor = createMockActor({
				items: [
					{
						id: 'item-1',
						name: 'Wand',
						rules: [
							{
								type: 'chargePool',
								id: 'pool-rule',
								identifier: 'wand',
								scope: 'item',
								max: '3',
								initial: 'max',
							},
						],
					},
				],
			});

			await syncActorPools(actor as unknown as Actor.Implementation);

			const pools = getPoolsForItem(actor as unknown as Actor.Implementation, 'item-1');
			expect(pools).toHaveLength(1);
			expect(pools[0]?.dieSize).toBeNull();
		});

		it('propagates a declared dieSize from rule into effective state', async () => {
			const actor = createMockActor({
				items: [
					{
						id: 'item-1',
						name: 'Combat Dice',
						rules: [
							{
								type: 'chargePool',
								id: 'pool-rule',
								identifier: 'combat-dice',
								scope: 'item',
								max: '4',
								dieSize: 'd6',
								initial: 'zero',
							},
						],
					},
				],
			});

			await syncActorPools(actor as unknown as Actor.Implementation);

			const pools = getPoolsForItem(actor as unknown as Actor.Implementation, 'item-1');
			expect(pools).toHaveLength(1);
			expect(pools[0]?.dieSize).toBe('d6');
		});

		it('coerces invalid dieSize values to null', async () => {
			const actor = createMockActor({
				items: [
					{
						id: 'item-1',
						name: 'Bogus',
						rules: [
							{
								type: 'chargePool',
								id: 'pool-rule',
								identifier: 'bogus',
								scope: 'item',
								max: '1',
								dieSize: 'd7' as unknown as string,
								initial: 'max',
							},
						],
					},
				],
			});

			await syncActorPools(actor as unknown as Actor.Implementation);

			const pools = getPoolsForItem(actor as unknown as Actor.Implementation, 'item-1');
			expect(pools[0]?.dieSize).toBeNull();
		});
	});

	describe('modifyPool (poolType=charge)', () => {
		it('upgrades the dieSize on a charge pool', async () => {
			const actor = createMockActor({
				items: [
					{
						id: 'item-1',
						name: 'Combat Dice',
						rules: [
							{
								type: 'chargePool',
								id: 'pool-rule',
								identifier: 'combat-dice',
								scope: 'item',
								max: '4',
								dieSize: 'd6',
								initial: 'zero',
							},
						],
					},
					{
						id: 'item-2',
						name: 'Combat Tactics L5',
						rules: [
							{
								type: 'modifyPool',
								id: 'mod-1',
								poolType: 'charge',
								poolIdentifier: 'combat-dice',
								dieSize: 'd8',
							},
						],
					},
				],
			});

			await syncActorPools(actor as unknown as Actor.Implementation);

			const pools = getPoolsForItem(actor as unknown as Actor.Implementation, 'item-1');
			expect(pools[0]?.dieSize).toBe('d8');
		});

		it('applies additive maxDelta to a charge pool', async () => {
			const actor = createMockActor({
				items: [
					{
						id: 'item-1',
						name: 'Combat Dice',
						rules: [
							{
								type: 'chargePool',
								id: 'pool-rule',
								identifier: 'combat-dice',
								scope: 'item',
								max: '4',
								dieSize: 'd6',
								initial: 'max',
							},
						],
					},
					{
						id: 'item-2',
						name: 'Fit for Any Battlefield(2)',
						rules: [
							{
								type: 'modifyPool',
								id: 'mod-1',
								poolType: 'charge',
								poolIdentifier: 'combat-dice',
								maxDelta: '+1',
							},
						],
					},
				],
			});

			await syncActorPools(actor as unknown as Actor.Implementation);

			const pools = getPoolsForItem(actor as unknown as Actor.Implementation, 'item-1');
			expect(pools[0]?.max).toBe(5);
		});

		it('ignores modifiers with poolType=dice when targeting a charge pool', async () => {
			const actor = createMockActor({
				items: [
					{
						id: 'item-1',
						name: 'Combat Dice',
						rules: [
							{
								type: 'chargePool',
								id: 'pool-rule',
								identifier: 'combat-dice',
								scope: 'item',
								max: '4',
								dieSize: 'd6',
								initial: 'max',
							},
						],
					},
					{
						id: 'item-2',
						name: 'Wrong-target modifier',
						rules: [
							{
								type: 'modifyPool',
								id: 'mod-1',
								poolType: 'dice',
								poolIdentifier: 'combat-dice',
								dieSize: 'd10',
							},
						],
					},
				],
			});

			await syncActorPools(actor as unknown as Actor.Implementation);

			const pools = getPoolsForItem(actor as unknown as Actor.Implementation, 'item-1');
			expect(pools[0]?.dieSize).toBe('d6');
		});
	});

	describe('hidden pools', () => {
		// An item that carries a player-facing budget alongside an internal gate:
		// one use spends one charge from each, but only the budget should render.
		function createGatedFeatureActor(gateHidden: boolean | undefined) {
			return createMockActor({
				items: [
					{
						id: 'item-1',
						name: 'Gated Feature',
						rules: [
							{
								type: 'chargePool',
								id: 'budget-pool-rule',
								identifier: 'budget',
								label: 'Budget',
								scope: 'item',
								max: '3',
								initial: 'max',
							},
							{
								type: 'chargePool',
								id: 'gate-pool-rule',
								identifier: 'gate',
								label: 'Gate',
								scope: 'item',
								max: '1',
								initial: 'max',
								...(gateHidden === undefined ? {} : { hidden: gateHidden }),
							},
							{
								type: 'chargeConsumer',
								id: 'budget-consumer-rule',
								poolIdentifier: 'budget',
								poolScope: 'item',
								cost: '1',
							},
							{
								type: 'chargeConsumer',
								id: 'gate-consumer-rule',
								poolIdentifier: 'gate',
								poolScope: 'item',
								cost: '1',
							},
						],
					},
				],
			});
		}

		it('leaves a hidden pool out of the item display while keeping the visible one', async () => {
			const actor = createGatedFeatureActor(true);
			await syncActorPools(actor as unknown as Actor.Implementation);

			const pools = getPoolsForItem(actor as unknown as Actor.Implementation, 'item-1');

			expect(pools.map((pool) => pool.identifier)).toEqual(['budget']);
		});

		it('includes a hidden pool when asked, so it can still be adjusted by hand', async () => {
			// The badge row is the readout; the adjust dialog is the management
			// surface. A gate with no badge must still be reachable to correct.
			const actor = createGatedFeatureActor(true);
			await syncActorPools(actor as unknown as Actor.Implementation);

			const pools = getPoolsForItem(actor as unknown as Actor.Implementation, 'item-1', undefined, {
				includeHidden: true,
			});

			expect(pools.map((pool) => pool.identifier).sort()).toEqual(['budget', 'gate']);
			expect(pools.find((pool) => pool.identifier === 'gate')?.hidden).toBe(true);
		});

		it('shows both pools when neither declares the field', async () => {
			const actor = createGatedFeatureActor(undefined);
			await syncActorPools(actor as unknown as Actor.Implementation);

			const pools = getPoolsForItem(actor as unknown as Actor.Implementation, 'item-1');

			expect(pools.map((pool) => pool.identifier).sort()).toEqual(['budget', 'gate']);
			expect(pools.every((pool) => pool.hidden === false)).toBe(true);
		});

		it('shows a pool that declares the field as false', async () => {
			const actor = createGatedFeatureActor(false);
			await syncActorPools(actor as unknown as Actor.Implementation);

			const pools = getPoolsForItem(actor as unknown as Actor.Implementation, 'item-1');

			expect(pools.map((pool) => pool.identifier).sort()).toEqual(['budget', 'gate']);
		});

		it('still spends a hidden pool on use', async () => {
			const actor = createGatedFeatureActor(true);
			await syncActorPools(actor as unknown as Actor.Implementation);

			const item = actor.items.contents[0];
			const result = await consumeOnResolvedItemUse(item as unknown as Item.Implementation, {
				isMiss: false,
				isCritical: false,
			});

			expect(result.ok).toBe(true);
			const storedPools = item.flags.nimble.chargePools as Record<string, Record<string, unknown>>;
			expect(storedPools.budget.current).toBe(2);
			expect(storedPools.gate.current).toBe(0);
		});

		it('still reports a hidden pool in the consumption detail used by the chat card', async () => {
			const actor = createGatedFeatureActor(true);
			await syncActorPools(actor as unknown as Actor.Implementation);

			const item = actor.items.contents[0];
			const result = await consumeOnResolvedItemUse(item as unknown as Item.Implementation, {
				isMiss: false,
				isCritical: false,
			});

			expect(result.consumption?.map((entry) => entry.poolLabel).sort()).toEqual([
				'Budget',
				'Gate',
			]);
		});

		it('still blocks activation when a hidden pool is empty', async () => {
			const actor = createGatedFeatureActor(true);
			await syncActorPools(actor as unknown as Actor.Implementation);

			const item = actor.items.contents[0];
			await consumeOnResolvedItemUse(item as unknown as Item.Implementation, {
				isMiss: false,
				isCritical: false,
			});

			const validation = validateItemChargeConsumption(item as unknown as Item.Implementation);

			expect(validation.ok).toBe(false);
			expect(validation.failure?.code).toBe('insufficientCharges');
			expect(validation.failure?.poolIdentifier).toBe('gate');
			expect(validation.failure?.available).toBe(0);
		});

		it('leaves a hidden pool out of the rest recovery preview but still recovers it', async () => {
			const actor = createMockActor({
				items: [
					{
						id: 'item-1',
						name: 'Gated Feature',
						rules: [
							{
								type: 'chargePool',
								id: 'gate-pool-rule',
								identifier: 'gate',
								label: 'Gate',
								scope: 'item',
								max: '1',
								initial: 'max',
								hidden: true,
								recoveries: [{ trigger: 'safeRest', mode: 'refresh', value: '1' }],
							},
						],
						itemFlags: {
							nimble: {
								chargePools: {
									gate: { current: 0, max: 1, recoveries: [] },
								},
							},
						},
					},
				],
			});

			expect(previewRecovery(actor as unknown as Actor.Implementation, 'safeRest')).toEqual([]);

			await applyRestRecovery(actor as unknown as Actor.Implementation, 'safe');

			const item = actor.items.contents[0];
			const storedPools = item.flags.nimble.chargePools as Record<string, Record<string, unknown>>;
			expect(storedPools.gate.current).toBe(1);
		});
	});

	describe('temporary uses', () => {
		const quickWit = { trigger: 'onInitiativeRolled', mode: 'add', value: '2', temporary: true };

		function songweaver(current: number, temporary = 0, recoveries: unknown[] = []) {
			const actor = createMockActor({
				items: [
					{
						id: 'inspiration-item',
						name: "Songweaver's Inspiration",
						rules: [
							{
								type: 'chargePool',
								id: 'pool-rule',
								identifier: 'inspiration',
								scope: 'item',
								max: '6',
								initial: 'max',
								recoveries: [{ trigger: 'safeRest', mode: 'refresh', value: '0' }, ...recoveries],
							} as unknown as MockRule,
						],
						itemFlags: {
							nimble: { chargePools: { inspiration: { current, max: 6, temporary } } },
						},
					},
				],
			});
			const pool = () =>
				(actor.items.contents[0].flags.nimble.chargePools as Record<string, unknown>)
					.inspiration as { current: number; temporary?: number };
			return { actor: actor as unknown as Actor.Implementation, pool };
		}

		it('adds temporary uses, counted apart from the others', async () => {
			const { actor, pool } = songweaver(3, 0, [quickWit]);

			await applyRecoveryToActorIfEligible(actor, 'onInitiativeRolled');

			expect(pool()).toMatchObject({ current: 5, temporary: 2 });
		});

		it('counts only the uses the maximum lets in as temporary', async () => {
			const { actor, pool } = songweaver(5, 0, [quickWit]);

			await applyRecoveryToActorIfEligible(actor, 'onInitiativeRolled');

			expect(pool()).toMatchObject({ current: 6, temporary: 1 });
		});

		it('adds them from a Modify Pool refill too', async () => {
			const { actor, pool } = songweaver(3);
			const items = (actor as unknown as MockActor).items.contents;
			items.push({
				...items[0],
				id: 'quick-wit',
				name: 'Quick Wit',
				rules: new Map([
					[
						'0',
						{
							type: 'modifyPool',
							poolType: 'charge',
							poolIdentifier: 'inspiration',
							addRefills: [quickWit],
						} as unknown as MockRule,
					],
				]),
				flags: { nimble: { chargePools: {} } },
			});

			await applyRecoveryToActorIfEligible(actor, 'onInitiativeRolled');

			expect(pool()).toMatchObject({ current: 5, temporary: 2 });
		});

		it('names the features that give temporary uses, for the sheet', () => {
			const own = songweaver(3, 0, [quickWit]).actor;
			const added = songweaver(3).actor;
			const items = (added as unknown as MockActor).items.contents;
			items.push({
				...items[0],
				id: 'quick-wit',
				name: 'Quick Wit',
				rules: new Map([
					[
						'0',
						{
							type: 'modifyPool',
							poolType: 'charge',
							poolIdentifier: 'inspiration',
							addRefills: [quickWit],
							parentDocument: { name: 'Quick Wit' },
						} as unknown as MockRule,
					],
				]),
				flags: { nimble: { chargePools: {} } },
			});

			const sources = (actor: Actor.Implementation) =>
				temporaryUseSources(
					buildEffectiveChargePoolMap(actor as unknown as CharacterActorLike).inspiration,
				);
			expect(sources(own)).toEqual(["Songweaver's Inspiration"]);
			expect(sources(added)).toEqual(['Quick Wit']);
			expect(sources(songweaver(3).actor)).toEqual([]);
		});

		it('spends temporary uses first', async () => {
			const { actor, pool } = songweaver(6, 2);

			await adjustPool(actor, 'inspiration', 'set', 5);
			expect(pool()).toMatchObject({ current: 5, temporary: 1 });

			await adjustPool(actor, 'inspiration', 'set', 2);
			expect(pool()).toMatchObject({ current: 2, temporary: 0 });
		});

		it('keeps temporary uses when uses are added', async () => {
			const { actor, pool } = songweaver(4, 2);

			await adjustPool(actor, 'inspiration', 'add', 1);

			expect(pool()).toMatchObject({ current: 5, temporary: 2 });
		});

		it('takes the temporary uses away when the encounter ends', async () => {
			const { actor, pool } = songweaver(5, 2);

			await applyEncounterRecovery(actor, 'encounterEnd');

			expect(pool()).toMatchObject({ current: 3, temporary: 0 });
		});
	});
});

describe('a charge consumer that allows a use with no charge', () => {
	function beastshift(current: number, allowFree = true) {
		return createMockActor({
			items: [
				{
					id: 'beastshift',
					name: 'Beastshift',
					rules: [
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'beastshift',
							scope: 'item',
							max: '3',
							initial: 'max',
						},
						{
							type: 'chargeConsumer',
							id: 'consume-rule',
							poolIdentifier: 'beastshift',
							poolScope: 'item',
							cost: '1',
							allowFree,
						},
					],
					itemFlags: {
						nimble: { chargePools: { beastshift: { current, max: 3, recoveries: [] } } },
					},
				},
			],
		});
	}

	const itemOf = (actor: MockActor) => actor.items.contents[0] as unknown as Item.Implementation;

	it('offers the use with no charge only when the rule allows it', () => {
		const allowed = beastshift(1);
		const paid = beastshift(1, false);

		expect(
			itemOffersFreeUse(allowed as unknown as CharacterActorLike, itemOf(allowed) as never),
		).toBe(true);
		expect(itemOffersFreeUse(paid as unknown as CharacterActorLike, itemOf(paid) as never)).toBe(
			false,
		);
	});

	it('needs a charge for a use that spends one, and none for a use with no charge', () => {
		const actor = beastshift(0);

		expect(validateItemChargeConsumption(itemOf(actor)).ok).toBe(false);
		expect(validateItemChargeConsumption(itemOf(actor), { freeUse: true }).ok).toBe(true);
	});

	it('spends no charge on a use with no charge', async () => {
		const actor = beastshift(2);

		const result = await consumeOnResolvedItemUse(itemOf(actor), { freeUse: true });

		expect(result.ok).toBe(true);
		expect(result.consumption).toEqual([]);
		expect(actor.items.contents[0].update).not.toHaveBeenCalled();
	});

	it('spends the charge on a normal use', async () => {
		const actor = beastshift(2);

		const result = await consumeOnResolvedItemUse(itemOf(actor), {});

		expect(result.consumption?.[0]).toMatchObject({ previousValue: 2, currentValue: 1 });
	});

	it('needs no charge and spends none on a use free of its uses, also when no free use is allowed', async () => {
		const empty = beastshift(0, false);
		const full = beastshift(2, false);

		expect(validateItemChargeConsumption(itemOf(empty), { freeOfUses: true }).ok).toBe(true);
		const result = await consumeOnResolvedItemUse(itemOf(full), { freeOfUses: true });

		expect(result.ok).toBe(true);
		expect(result.consumption ?? []).toEqual([]);
		expect(full.items.contents[0].update).not.toHaveBeenCalled();
	});
});

describe('the fixed charge cost of a use', () => {
	function wandWithTwoCosts(current: number) {
		return createMockActor({
			items: [
				{
					id: 'wand-item',
					name: 'Wand',
					rules: [
						{ type: 'chargePool', id: 'pool', identifier: 'wand', scope: 'item', max: '4' },
						{ type: 'chargeConsumer', id: 'bolt', poolIdentifier: 'wand', cost: '2' },
						{ type: 'chargeConsumer', id: 'flare', poolIdentifier: 'wand', cost: '2' },
					],
					itemFlags: {
						nimble: { chargePools: { wand: { current, max: 4, recoveries: [], seeded: true } } },
					},
				},
			],
		});
	}

	const wandPool = (actor: MockActor) =>
		(actor.items.contents[0].flags.nimble.chargePools as Record<string, { current: number }>).wand;

	it('adds up all the costs on one pool, and spends none of them when the pool cannot pay the sum', async () => {
		const actor = wandWithTwoCosts(3);

		const result = await consumeOnResolvedItemUse(
			actor.items.contents[0] as unknown as Item.Implementation,
		);

		expect(result).toMatchObject({
			ok: false,
			failure: { code: 'insufficientCharges', required: 4, available: 3 },
		});
		expect(wandPool(actor).current).toBe(3);
	});

	it('spends the sum when the pool can pay it', async () => {
		const actor = wandWithTwoCosts(4);

		const result = await consumeOnResolvedItemUse(
			actor.items.contents[0] as unknown as Item.Implementation,
		);

		expect(result.ok).toBe(true);
		expect(wandPool(actor).current).toBe(0);
	});
});

const consumer = (cost: string, fields: Record<string, unknown> = {}) => ({
	type: 'chargeConsumer',
	id: `cost-${cost}`,
	poolIdentifier: 'focus',
	poolScope: 'item',
	costMode: 'fixed',
	cost,
	...fields,
});

/** A hero whose item has a pool of 3 charges with 2 left, and these rules. */
function focusHero(rules: Record<string, unknown>[], recoveries: Record<string, unknown>[] = []) {
	const pool = { type: 'chargePool', id: 'pool', identifier: 'focus', scope: 'item', max: '3' };
	const hero = heroWithItem({
		name: 'Focus',
		type: 'feature',
		rules: [{ ...pool, recoveries }, ...rules],
		rollData: { wounds: 0 },
		itemFlags: {
			[SYSTEM_ID]: { chargePools: { focus: { current: 2, max: 3, seeded: true, recoveries } } },
		},
	});
	const charges = () =>
		buildEffectiveChargePoolMap(hero.actor as unknown as CharacterActorLike).focus.current;
	return { ...hero, charges };
}

const game = (globalThis as unknown as { game: Record<string, unknown> }).game;

describe('a charge consumer with a cost of 0', () => {
	let saved: Record<string, unknown>;

	beforeEach(() => {
		saved = { combat: game.combat };
		game.combat = { id: 'c1', started: true, round: 1, turn: 0 };
	});

	afterEach(() => {
		Object.assign(game, saved);
	});

	it.each([
		['0', '0'],
		['a formula that comes to 0', '@wounds'],
	])('gives the card no charge record and still uses the 1/turn use: %s', async (_name, cost) => {
		const { item, charges } = focusHero([consumer(cost, { oncePerTurn: true })]);

		const used = await consumeOnResolvedItemUse(item);

		expect(used).toEqual({ ok: true, consumption: [] });
		expect(charges()).toBe(2);
		expect(validateItemChargeConsumption(item).failure?.code).toBe('usedThisTurn');
	});

	it('does not hide the spend of another consumer on the same pool', async () => {
		const { item, charges } = focusHero([consumer('0'), consumer('1')]);

		const used = await consumeOnResolvedItemUse(item);

		expect(used.consumption).toEqual([
			expect.objectContaining({ previousValue: 2, currentValue: 1, change: -1 }),
		]);
		expect(charges()).toBe(1);
	});

	it('still shows a recovery of the pool from the same use', async () => {
		const { item, charges } = focusHero(
			[consumer('0')],
			[{ trigger: 'onHit', mode: 'add', value: '1' }],
		);

		const used = await consumeOnResolvedItemUse(item);

		expect(used.consumption).toEqual([
			expect.objectContaining({
				change: 0,
				recovery: { trigger: 'onHit', previousValue: 2, newValue: 3 },
			}),
		]);
		expect(charges()).toBe(3);
	});

	it('does not stop a recovery that needs the pool not to be spent', async () => {
		const { item, charges } = focusHero(
			[consumer('0')],
			[{ trigger: 'onHit', mode: 'add', value: '1', notWhenSpent: true }],
		);

		await consumeOnResolvedItemUse(item);

		expect(charges()).toBe(3);
	});
});

describe('a copy that the hero does not hold', () => {
	const pool = { type: 'chargePool', id: 'pool', identifier: 'own', scope: 'item', max: '1' };

	/** A copy with these rules, used by a hero who has a pool of 2 charges named focus. */
	function copyOf(rules: Record<string, unknown>[]) {
		const hero = focusHero([]);
		const copy = {
			...ruleItem('copy', 'Copy', rules),
			uuid: 'Actor.hero.Item.copy',
			type: 'spell',
		};
		return { ...hero, copy: Object.assign(copy, { actor: hero.actor }) as unknown as Item };
	}

	it('can be used, as its own pool is not on the hero', async () => {
		const { copy } = copyOf([pool, consumer('1', { poolIdentifier: 'own' })]);

		expect(validateItemChargeConsumption(copy)).toEqual({ ok: true });
		expect(await consumeOnResolvedItemUse(copy)).toMatchObject({ ok: true });
	});

	it.each([
		['the copy has no pool', []],
		['the copy has a pool with the same identifier', [{ ...pool, identifier: 'focus' }]],
	])('still spends from a pool of the hero when %s', async (_name, ownPool) => {
		const { copy, charges } = copyOf([...ownPool, consumer('1')]);

		expect((await consumeOnResolvedItemUse(copy)).ok).toBe(true);
		expect(charges()).toBe(1);
	});

	it('is still refused when its pool is nowhere', () => {
		const { copy } = copyOf([consumer('1', { poolIdentifier: 'gone' })]);

		expect(validateItemChargeConsumption(copy).failure?.code).toBe('poolMissing');
	});
});
