import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	applyRefillToActorIfEligible,
	applyRefillTriggersToPools,
	setPoolFaces,
} from '../dicePoolRefill.js';
import { buildEffectiveDicePoolMap } from '../helpers.js';
import type { CharacterActorLike, DicePoolMap, DicePoolState, DiceRefillEntry } from '../types.js';

// The shared Foundry Die mock in tests/mocks/foundry.ts doesn't implement
// evaluate(), which rollSingleDieFace() in helpers.ts calls. Patch the Die
// constructor for this suite so it produces a deterministic face value.
beforeEach(() => {
	class DeterministicDie {
		faces: number;
		total: number;
		constructor({ faces }: { faces: number }) {
			this.faces = faces;
			this.total = faces;
		}
		async evaluate(): Promise<void> {}
	}
	(
		globalThis as unknown as { foundry: { dice: { terms: { Die: unknown } } } }
	).foundry.dice.terms.Die = DeterministicDie;
});

function makeActor(rollData: Record<string, unknown> = {}): CharacterActorLike {
	return {
		type: 'character',
		getRollData: vi.fn(() => rollData),
	} as unknown as CharacterActorLike;
}

function makePool(overrides: Partial<DicePoolState> = {}): DicePoolState {
	return {
		id: 'judgment',
		identifier: 'judgment',
		scope: 'item',
		sourceItemId: 'item-1',
		sourceItemName: 'Radiant Judgment',
		label: 'Judgment Dice',
		dieSize: 'd6',
		max: 2,
		faces: [],
		refills: [],
		consumption: 'manual',
		bonusOnAttackDelivery: null,
		...overrides,
	};
}

function refill(
	entry: Partial<DiceRefillEntry> & Pick<DiceRefillEntry, 'trigger'>,
): DiceRefillEntry {
	return {
		mode: 'add',
		value: '1',
		...entry,
	} as DiceRefillEntry;
}

describe('applyRefillTriggersToPools — setIfEmpty mode', () => {
	it('rolls fresh dice up to `value` when the pool is empty', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			judgment: makePool({
				faces: [],
				refills: [refill({ trigger: 'onAttacked', mode: 'setIfEmpty', value: '2' })],
			}),
		};

		const { nextPools, entries } = await applyRefillTriggersToPools(actor, pools, ['onAttacked']);

		expect(nextPools.judgment.faces).toHaveLength(2);
		expect(entries).toHaveLength(1);
		expect(entries[0].rolledFaces).toHaveLength(2);
		expect(entries[0].previousFaces).toEqual([]);
	});

	it('is a no-op when the pool already has live dice', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			judgment: makePool({
				faces: [5],
				refills: [refill({ trigger: 'onAttacked', mode: 'setIfEmpty', value: '2' })],
			}),
		};

		const { nextPools, entries } = await applyRefillTriggersToPools(actor, pools, ['onAttacked']);

		expect(nextPools.judgment.faces).toEqual([5]);
		expect(entries).toEqual([]);
	});

	it('is a no-op even when the pool is below max but non-empty', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			judgment: makePool({
				max: 3,
				faces: [4],
				refills: [refill({ trigger: 'onAttacked', mode: 'setIfEmpty', value: '3' })],
			}),
		};

		const { nextPools, entries } = await applyRefillTriggersToPools(actor, pools, ['onAttacked']);

		expect(nextPools.judgment.faces).toEqual([4]);
		expect(entries).toEqual([]);
	});

	it('clamps the roll count to pool.max', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			judgment: makePool({
				max: 2,
				faces: [],
				refills: [refill({ trigger: 'onAttacked', mode: 'setIfEmpty', value: '99' })],
			}),
		};

		const { nextPools, entries } = await applyRefillTriggersToPools(actor, pools, ['onAttacked']);

		expect(nextPools.judgment.faces).toHaveLength(2);
		expect(entries[0].rolledFaces).toHaveLength(2);
	});

	it('does not fire when the trigger does not match', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			judgment: makePool({
				faces: [],
				refills: [refill({ trigger: 'onAttacked', mode: 'setIfEmpty', value: '2' })],
			}),
		};

		const { nextPools, entries } = await applyRefillTriggersToPools(actor, pools, ['safeRest']);

		expect(nextPools.judgment.faces).toEqual([]);
		expect(entries).toEqual([]);
	});

	it('does not affect other modes on the same pool', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			fury: makePool({
				id: 'fury',
				identifier: 'fury',
				label: 'Fury Dice',
				max: 4,
				faces: [3, 3],
				refills: [refill({ trigger: 'safeRest', mode: 'refresh' })],
			}),
		};

		const { nextPools, entries } = await applyRefillTriggersToPools(actor, pools, ['safeRest']);

		expect(nextPools.fury.faces).toHaveLength(4);
		expect(entries).toHaveLength(1);
	});
});

describe('applyRefillTriggersToPools — clear mode', () => {
	it('wipes all dice when the trigger matches', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			judgment: makePool({
				faces: [3, 5],
				refills: [refill({ trigger: 'encounterEnd', mode: 'clear' })],
			}),
		};

		const { nextPools, entries } = await applyRefillTriggersToPools(actor, pools, ['encounterEnd']);

		expect(nextPools.judgment.faces).toEqual([]);
		expect(entries).toHaveLength(1);
		expect(entries[0].previousFaces).toEqual([3, 5]);
		expect(entries[0].newFaces).toEqual([]);
		expect(entries[0].rolledFaces).toEqual([]);
	});

	it('is a no-op when the pool is already empty (no spurious event)', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			judgment: makePool({
				faces: [],
				refills: [refill({ trigger: 'encounterEnd', mode: 'clear' })],
			}),
		};

		const { nextPools, entries } = await applyRefillTriggersToPools(actor, pools, ['encounterEnd']);

		expect(nextPools.judgment.faces).toEqual([]);
		expect(entries).toEqual([]);
	});

	it('does not fire when the trigger does not match', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			judgment: makePool({
				faces: [4],
				refills: [refill({ trigger: 'encounterEnd', mode: 'clear' })],
			}),
		};

		const { nextPools, entries } = await applyRefillTriggersToPools(actor, pools, ['onAttacked']);

		expect(nextPools.judgment.faces).toEqual([4]);
		expect(entries).toEqual([]);
	});

	it('ignores the value field (clearing is unconditional)', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			judgment: makePool({
				faces: [2, 3],
				refills: [refill({ trigger: 'encounterEnd', mode: 'clear', value: '99' })],
			}),
		};

		const { nextPools } = await applyRefillTriggersToPools(actor, pools, ['encounterEnd']);

		expect(nextPools.judgment.faces).toEqual([]);
	});
});

describe('applyRefillTriggersToPools — @poolMax / @poolCurrent tokens', () => {
	it('resolves @poolMax to the pool max for set mode (Oathsworn L14 scaling)', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			judgment: makePool({
				max: 3,
				faces: [],
				refills: [refill({ trigger: 'onAttacked', mode: 'set', value: '@poolMax' })],
			}),
		};

		const { nextPools } = await applyRefillTriggersToPools(actor, pools, ['onAttacked']);

		expect(nextPools.judgment.faces).toHaveLength(3);
	});

	it('resolves @poolMax against the per-pool max — Oathsworn L1 still gets 2 dice', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			judgment: makePool({
				max: 2,
				faces: [],
				refills: [refill({ trigger: 'onAttacked', mode: 'set', value: '@poolMax' })],
			}),
		};

		const { nextPools } = await applyRefillTriggersToPools(actor, pools, ['onAttacked']);

		expect(nextPools.judgment.faces).toHaveLength(2);
	});

	it('supports arithmetic on @poolMax (e.g. "@poolMax - 1")', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			judgment: makePool({
				max: 3,
				faces: [],
				refills: [refill({ trigger: 'safeRest', mode: 'set', value: '@poolMax - 1' })],
			}),
		};

		const { nextPools } = await applyRefillTriggersToPools(actor, pools, ['safeRest']);

		expect(nextPools.judgment.faces).toHaveLength(2);
	});

	it('resolves @poolCurrent to the current face count', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			judgment: makePool({
				max: 5,
				faces: [4, 5],
				refills: [refill({ trigger: 'safeRest', mode: 'add', value: '@poolCurrent' })],
			}),
		};

		const { nextPools } = await applyRefillTriggersToPools(actor, pools, ['safeRest']);

		// add mode rolls min(@poolCurrent=2, room=3) = 2 new dice -> 4 total faces.
		expect(nextPools.judgment.faces).toHaveLength(4);
	});

	it('mixes pool tokens with actor rollData references', async () => {
		const actor = makeActor({ level: 5 });
		const pools: DicePoolMap = {
			judgment: makePool({
				max: 10,
				faces: [],
				refills: [refill({ trigger: 'safeRest', mode: 'set', value: '@poolMax - @level' })],
			}),
		};

		const { nextPools } = await applyRefillTriggersToPools(actor, pools, ['safeRest']);

		expect(nextPools.judgment.faces).toHaveLength(5);
	});

	it('leaves plain numeric refill values untouched (regression)', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			judgment: makePool({
				max: 5,
				faces: [],
				refills: [refill({ trigger: 'onAttacked', mode: 'set', value: '2' })],
			}),
		};

		const { nextPools } = await applyRefillTriggersToPools(actor, pools, ['onAttacked']);

		expect(nextPools.judgment.faces).toHaveLength(2);
	});
});

// End-to-end check that the shape shipped in radiant-judgement.json plus the
// L14 modifyPool produces the rulebook-correct refill behavior.
describe('Oathsworn Radiant Judgement (post-Task-4 pack shape)', () => {
	type MockRule = { type: string; [key: string]: unknown };
	type MockItem = {
		id: string;
		name: string;
		rules: Map<string, MockRule>;
		flags: Record<string, Record<string, unknown>>;
	};

	function judgmentPoolRule(): MockRule {
		return {
			type: 'dicePool',
			id: 'judgment-pool-base',
			identifier: 'judgment',
			scope: 'item',
			dieSize: 'd6',
			max: '2',
			initial: 'zero',
			refills: [
				{ trigger: 'onAttacked', mode: 'setIfEmpty', value: '@poolMax' },
				{ trigger: 'encounterEnd', mode: 'clear', value: '0' },
			],
		};
	}

	function l14ModifyRule(): MockRule {
		return {
			type: 'modifyPool',
			id: 'judgment-plus1-l14',
			poolType: 'dice',
			poolIdentifier: 'judgment',
			maxDelta: '+1',
		};
	}

	function makeOathsworn(rules: MockRule[]): CharacterActorLike {
		const item: MockItem = {
			id: 'radiant-judgement',
			name: 'Radiant Judgement',
			rules: new Map(rules.map((rule, idx) => [String(idx), rule])),
			flags: {},
		};
		return {
			type: 'character',
			items: { contents: [item], get: () => item },
			flags: {},
			getRollData: vi.fn(() => ({})),
		} as unknown as CharacterActorLike;
	}

	it('L1 empty pool: onAttacked refills to 2 dice', async () => {
		const actor = makeOathsworn([judgmentPoolRule()]);
		const pools = buildEffectiveDicePoolMap(actor);
		expect(pools.judgment.max).toBe(2);

		const { nextPools } = await applyRefillTriggersToPools(actor, pools, ['onAttacked']);

		expect(nextPools.judgment.faces).toHaveLength(2);
	});

	it('L1 non-empty pool: onAttacked is a no-op (no double-set on repeat attacks)', async () => {
		const actor = makeOathsworn([judgmentPoolRule()]);
		const pools = buildEffectiveDicePoolMap(actor);
		pools.judgment.faces = [4, 5];

		const { nextPools, entries } = await applyRefillTriggersToPools(actor, pools, ['onAttacked']);

		expect(nextPools.judgment.faces).toEqual([4, 5]);
		expect(entries).toEqual([]);
	});

	it('L14 empty pool: onAttacked refills to 3 dice (max bumped by modifyPool)', async () => {
		const actor = makeOathsworn([judgmentPoolRule(), l14ModifyRule()]);
		const pools = buildEffectiveDicePoolMap(actor);
		expect(pools.judgment.max).toBe(3);

		const { nextPools } = await applyRefillTriggersToPools(actor, pools, ['onAttacked']);

		expect(nextPools.judgment.faces).toHaveLength(3);
	});

	it('encounterEnd wipes the Judgment Dice pool', async () => {
		const actor = makeOathsworn([judgmentPoolRule()]);
		const pools = buildEffectiveDicePoolMap(actor);
		pools.judgment.faces = [4, 6];

		const { nextPools, entries } = await applyRefillTriggersToPools(actor, pools, ['encounterEnd']);

		expect(nextPools.judgment.faces).toEqual([]);
		expect(entries).toHaveLength(1);
		expect(entries[0].trigger).toBe('encounterEnd');
	});
});

describe('applyRefillTriggersToPools — entry predicates', () => {
	function makeActorWithDomain(tags: string[]): CharacterActorLike {
		return {
			type: 'character',
			getRollData: vi.fn(() => ({})),
			getDomain: vi.fn(() => new Set(tags)),
		} as unknown as CharacterActorLike;
	}

	it('applies an entry whose predicate matches the actor domain', async () => {
		const actor = makeActorWithDomain(['self:raging']);
		const pools: DicePoolMap = {
			fury: makePool({
				id: 'fury',
				identifier: 'fury',
				dieSize: 'd4',
				max: 3,
				refills: [refill({ trigger: 'onTurnStart', predicate: { self: 'raging' } })],
			}),
		};

		const { nextPools } = await applyRefillTriggersToPools(actor, pools, ['onTurnStart']);
		expect(nextPools.fury.faces).toHaveLength(1);
	});

	it('skips an entry whose predicate fails against the actor domain', async () => {
		const actor = makeActorWithDomain([]);
		const pools: DicePoolMap = {
			fury: makePool({
				id: 'fury',
				identifier: 'fury',
				dieSize: 'd4',
				max: 3,
				refills: [refill({ trigger: 'onTurnStart', predicate: { self: 'raging' } })],
			}),
		};

		const { nextPools, entries } = await applyRefillTriggersToPools(actor, pools, ['onTurnStart']);
		expect(nextPools.fury.faces).toHaveLength(0);
		expect(entries).toHaveLength(0);
	});

	it('applies entries without a predicate regardless of domain', async () => {
		const actor = makeActorWithDomain([]);
		const pools: DicePoolMap = {
			fury: makePool({
				id: 'fury',
				identifier: 'fury',
				dieSize: 'd4',
				max: 3,
				refills: [refill({ trigger: 'onTurnStart' })],
			}),
		};

		const { nextPools } = await applyRefillTriggersToPools(actor, pools, ['onTurnStart']);
		expect(nextPools.fury.faces).toHaveLength(1);
	});

	it('treats a predicate as failing when the actor exposes no domain', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			fury: makePool({
				id: 'fury',
				identifier: 'fury',
				refills: [refill({ trigger: 'onTurnStart', predicate: { self: 'raging' } })],
			}),
		};

		const { nextPools } = await applyRefillTriggersToPools(actor, pools, ['onTurnStart']);
		expect(nextPools.fury.faces).toHaveLength(0);
	});
});

describe('applyRefillTriggersToPools — minFace floor', () => {
	it('raises rolled faces below the floor', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			fury: makePool({
				id: 'fury',
				identifier: 'fury',
				dieSize: 'd4',
				max: 3,
				minFace: 6,
				refills: [refill({ trigger: 'onTurnStart', mode: 'add', value: '2' })],
			}),
		};

		const { nextPools } = await applyRefillTriggersToPools(actor, pools, ['onTurnStart']);
		// The deterministic test die always rolls its max face (4 on a d4),
		// which is below the floor of 6 and must be raised.
		expect(nextPools.fury.faces).toEqual([6, 6]);
	});

	it('leaves faces at or above the floor untouched', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			fury: makePool({
				id: 'fury',
				identifier: 'fury',
				dieSize: 'd12',
				max: 2,
				minFace: 6,
				refills: [refill({ trigger: 'onTurnStart', mode: 'add', value: '1' })],
			}),
		};

		const { nextPools } = await applyRefillTriggersToPools(actor, pools, ['onTurnStart']);
		// Deterministic die rolls 12, already above the floor.
		expect(nextPools.fury.faces).toEqual([12]);
	});

	it('applies no floor when minFace is absent', async () => {
		const actor = makeActor();
		const pools: DicePoolMap = {
			fury: makePool({
				id: 'fury',
				identifier: 'fury',
				dieSize: 'd4',
				max: 1,
				refills: [refill({ trigger: 'onTurnStart', mode: 'add', value: '1' })],
			}),
		};

		const { nextPools } = await applyRefillTriggersToPools(actor, pools, ['onTurnStart']);
		expect(nextPools.fury.faces).toEqual([4]);
	});
});

describe('applyRefillToActorIfEligible - resource-recovery automation gate', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	// A character actor carrying a dicePool rule whose pool refreshes on a safe
	// rest, so a rest refill would persist new faces to the owning item.
	function makePoolActorWithRestRefill() {
		const item = {
			id: 'item-1',
			name: 'Radiant Judgment',
			flags: {},
			rules: new Map([
				[
					'rule-1',
					{
						type: 'dicePool',
						disabled: false,
						id: 'judgment',
						identifier: 'judgment',
						scope: 'item',
						dieSize: 'd6',
						max: '2',
						initial: 'zero',
						refills: [{ trigger: 'safeRest', mode: 'refresh', value: '0' }],
					},
				],
			]),
			update: vi.fn(async () => undefined),
		};
		const actor = {
			type: 'character',
			getRollData: vi.fn(() => ({})),
			items: { contents: [item], get: (id: string) => (id === item.id ? item : undefined) },
			update: vi.fn(async () => undefined),
		} as unknown as CharacterActorLike;
		return { actor, item };
	}

	it('refills pools on rest when resource-recovery automation is on', async () => {
		vi.stubGlobal('game', { settings: { get: () => true } });
		const { actor, item } = makePoolActorWithRestRefill();

		await applyRefillToActorIfEligible(actor as unknown as Actor, 'safeRest');

		expect(item.update).toHaveBeenCalledTimes(1);
	});

	it('does nothing on rest when resource-recovery automation is off', async () => {
		vi.stubGlobal('game', { settings: { get: () => false } });
		const { actor, item } = makePoolActorWithRestRefill();

		await applyRefillToActorIfEligible(actor as unknown as Actor, 'safeRest');

		expect(item.update).not.toHaveBeenCalled();
	});
});

describe('setPoolFaces — change reason', () => {
	function makePoolActor(faces: number[]) {
		const item = {
			id: 'item-1',
			name: 'Radiant Judgment',
			flags: { nimble: { dicePools: { judgment: { faces } } } },
			rules: new Map([
				[
					'rule-1',
					{
						type: 'dicePool',
						disabled: false,
						id: 'judgment',
						identifier: 'judgment',
						scope: 'item',
						dieSize: 'd6',
						max: '3',
						initial: 'zero',
						refills: [],
					},
				],
			]),
			update: vi.fn(async () => undefined),
		};
		return {
			type: 'character',
			getRollData: vi.fn(() => ({})),
			items: { contents: [item], get: (id: string) => (id === item.id ? item : undefined) },
			update: vi.fn(async () => undefined),
		} as unknown as Actor;
	}

	function hooksCall() {
		return (globalThis as unknown as { Hooks: { call: ReturnType<typeof vi.fn> } }).Hooks.call;
	}

	beforeEach(() => {
		hooksCall().mockClear();
	});

	it('announces a manual change by default', async () => {
		await setPoolFaces(makePoolActor([2]), 'judgment', [2, 5]);

		expect(hooksCall()).toHaveBeenCalledWith(
			'nimble.dicePool.changed',
			expect.objectContaining({ previousFaces: [2], newFaces: [2, 5], reason: 'manual' }),
		);
	});

	it('announces a refund when the caller asks for it', async () => {
		await setPoolFaces(makePoolActor([2]), 'judgment', [2, 5], 'refund');

		expect(hooksCall()).toHaveBeenCalledWith(
			'nimble.dicePool.changed',
			expect.objectContaining({ previousFaces: [2], newFaces: [2, 5], reason: 'refund' }),
		);
	});
});
