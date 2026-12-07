import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import type { EffectNode, PoolNode } from '#types/effectTree.js';
import * as chargePoolRecoverModule from '../../utils/chargePool/chargePoolRecover.js';
import * as chargePoolSyncModule from '../../utils/chargePool/chargePoolSync.js';
import { UseReceipt } from '../../utils/cost/useReceipt.js';
import * as dicePoolRefillModule from '../../utils/dicePool/dicePoolRefill.js';
import * as dicePoolSyncModule from '../../utils/dicePool/dicePoolSync.js';
import { ItemActivationManager, testDependencies } from '../ItemActivationManager.js';

// Spy on the helper module exports rather than vi.mock — the dispatcher
// calls these via the module namespace, so a spy on the module symbol
// intercepts cleanly without the hoisting / path-resolution gotchas of
// vi.mock on relative imports.
const mockRollDieIntoPool = vi
	.spyOn(dicePoolRefillModule, 'rollDieIntoPool')
	.mockResolvedValue({ applied: true, face: 4 });
const mockRollPoolFresh = vi
	.spyOn(dicePoolRefillModule, 'rollPoolFresh')
	.mockResolvedValue({ applied: true, raised: [] });
const mockEmitDicePoolChanged = vi
	.spyOn(dicePoolRefillModule, 'emitDicePoolChanged')
	.mockImplementation(() => {});
const mockSetPoolFaces = vi.spyOn(dicePoolRefillModule, 'setPoolFaces').mockResolvedValue(true);
const mockAdjustPool = vi.spyOn(chargePoolRecoverModule, 'adjustPool').mockResolvedValue(true);

/** The pool of this id that the actor or one of its items stores, in place of the rules. */
function storedPool(actor: unknown, key: 'dicePools' | 'chargePools', poolId: string) {
	const holder = actor as PoolMockActor | null;
	const owners = [holder, ...(holder?.items.contents ?? [])];
	for (const owner of owners) {
		const pools = (
			owner?.flags?.[SYSTEM_ID] as Record<string, Record<string, object>> | undefined
		)?.[key];
		if (pools?.[poolId]) return { id: poolId, ...pools[poolId] } as never;
	}
	return null;
}
vi.spyOn(dicePoolSyncModule, 'dicePoolById').mockImplementation((actor, poolId) =>
	storedPool(actor, 'dicePools', poolId),
);
vi.spyOn(chargePoolSyncModule, 'chargePoolById').mockImplementation((actor, poolId) =>
	storedPool(actor, 'chargePools', poolId),
);

interface PoolMockActor {
	uuid: string;
	type: string;
	token: null;
	system: { savingThrows: Record<string, { mod: number }> };
	getRollData: () => Record<string, unknown>;
	getDomain: () => string[];
	items: { contents: Array<{ id: string; flags?: Record<string, unknown> }> };
	flags?: Record<string, unknown>;
}

function makeActor(level: number, options: Partial<PoolMockActor> = {}): PoolMockActor {
	return {
		uuid: 'actor-uuid',
		type: 'character',
		token: null,
		system: {
			savingThrows: {
				strength: { mod: 0 },
				dexterity: { mod: 0 },
				will: { mod: 0 },
				intelligence: { mod: 0 },
			},
		},
		getRollData: () => ({ level }),
		getDomain: () => [`level:${level}`],
		items: { contents: [] },
		...options,
	};
}

function makeItem(actor: PoolMockActor | null, effects: EffectNode[]) {
	return {
		type: 'feature',
		name: 'Test Pool Item',
		actor,
		system: { activation: { effects } },
	};
}

function poolNode(overrides: Partial<PoolNode>): PoolNode {
	return {
		id: overrides.id ?? 'pool-node-1',
		type: 'pool',
		poolType: overrides.poolType ?? 'dice',
		action: overrides.action ?? 'rollDie',
		poolIdentifier: overrides.poolIdentifier ?? 'fury',
		value: overrides.value ?? 1,
		predicate: overrides.predicate ?? {},
		suppressChat: overrides.suppressChat,
		parentContext: null,
		parentNode: null,
		result: overrides.result ?? null,
	};
}

describe('ItemActivationManager: pool effect node dispatch', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockRollDieIntoPool.mockResolvedValue({ applied: true, face: 4 });
		mockRollPoolFresh.mockResolvedValue({ applied: true, raised: [] });
		mockSetPoolFaces.mockResolvedValue(true);
		mockAdjustPool.mockResolvedValue(true);
		// Ensure game.user.targets is iterable for the manager's _targets collection.
		const gameGlobal = globalThis as unknown as {
			game: { user: { targets?: unknown[] } };
		};
		gameGlobal.game.user.targets = [];
		// Clone nodes like the real reconstructEffectsTree does: pool results
		// must land on the reconstructed (cloned) nodes the chat card
		// serializes, not on the pre-reconstruction originals.
		testDependencies.reconstructEffectsTree = ((effects: EffectNode[]) =>
			effects.map((node) => structuredClone(node))) as never;
	});

	function buildManager(actor: PoolMockActor | null, effects: EffectNode[]) {
		const item = makeItem(actor, effects);
		return new ItemActivationManager(
			item as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
			{ fastForward: true },
		);
	}

	async function runAndGetNode(actor: PoolMockActor | null, original: PoolNode): Promise<PoolNode> {
		const manager = buildManager(actor, [original]);
		const result = await manager.getData();
		// Pool side effects are deferred: a use calls this after its costs are spent.
		await manager.applyDeferredPoolNodes(new UseReceipt(null));
		const dispatched = (result.activation?.effects ?? []).find(
			(n: EffectNode) => n.id === original.id,
		);
		return dispatched as PoolNode;
	}

	it('defers pool side effects until applyDeferredPoolNodes is called (blocked uses stay side-effect free)', async () => {
		const actor = makeActor(3);
		const manager = buildManager(actor, [
			poolNode({ poolType: 'dice', action: 'rollDie', value: 1 }),
		]);
		await manager.getData();

		expect(mockRollDieIntoPool).not.toHaveBeenCalled();

		await manager.applyDeferredPoolNodes(new UseReceipt(null));
		expect(mockRollDieIntoPool).toHaveBeenCalledTimes(1);

		// Idempotent: a second call must not re-apply the same nodes.
		await manager.applyDeferredPoolNodes(new UseReceipt(null));
		expect(mockRollDieIntoPool).toHaveBeenCalledTimes(1);
	});

	it('applies a pool node whose stored parent is not a damage or saving-throw node', async () => {
		// `reconstructEffectsTree` only re-parents children of damage/savingThrow nodes, so
		// collecting deferred pool nodes from the reconstructed tree alone could lose one
		// parented elsewhere. Collection reads the flat list instead, which keeps this case
		// working regardless of what the tree does with the node.
		const { reconstructEffectsTree } = await import(
			'../../utils/treeManipulation/reconstructEffectsTree.js'
		);
		testDependencies.reconstructEffectsTree = reconstructEffectsTree as never;

		const healing: EffectNode = {
			id: 'healing-node',
			type: 'healing',
			formula: '1d4',
			healingType: 'healing',
			parentContext: null,
			parentNode: null,
		} as unknown as EffectNode;
		const poolNodeUnderHealing: PoolNode = {
			...poolNode({ poolType: 'dice', action: 'rollDie', value: 1 }),
			parentNode: 'healing-node',
			parentContext: 'hit',
		};

		const manager = buildManager(makeActor(3), [healing, poolNodeUnderHealing]);
		await manager.getData();
		await manager.applyDeferredPoolNodes(new UseReceipt(null));

		expect(mockRollDieIntoPool).toHaveBeenCalledTimes(1);
	});

	describe('dice pools', () => {
		it('rollDie: invokes rollDieIntoPool once per value', async () => {
			const actor = makeActor(3);
			const out = await runAndGetNode(
				actor,
				poolNode({ poolType: 'dice', action: 'rollDie', value: 2 }),
			);

			expect(mockRollDieIntoPool).toHaveBeenCalledTimes(2);
			expect(mockRollDieIntoPool.mock.calls[0][1]).toBe('fury');
			expect(out.result?.applied).toBe(true);
		});

		it('rollDie: announces one gain for all its dice, not one per die', async () => {
			const actor = makeActor(3);
			await runAndGetNode(actor, poolNode({ poolType: 'dice', action: 'rollDie', value: 2 }));

			for (const call of mockRollDieIntoPool.mock.calls) {
				expect(call[2]).toMatchObject({ emitChange: false });
			}
			expect(mockEmitDicePoolChanged).toHaveBeenCalledTimes(1);
			expect(mockEmitDicePoolChanged.mock.calls[0][1]).toBe('fury');
		});

		it('rollDie: announces the faces before the rolls first, then the faces after them', async () => {
			const pool = { label: 'Fury Dice', faces: [2] };
			const item = { id: 'rage', flags: { [SYSTEM_ID]: { dicePools: { fury: pool } } } };
			const actor = makeActor(3, { items: { contents: [item] } });
			mockRollDieIntoPool.mockImplementation(async () => {
				pool.faces = [...pool.faces, 4];
				return { applied: true, face: 4 };
			});
			await runAndGetNode(actor, poolNode({ poolType: 'dice', action: 'rollDie', value: 2 }));
			mockRollDieIntoPool.mockResolvedValue({ applied: true, face: 4 });

			expect(mockEmitDicePoolChanged).toHaveBeenCalledTimes(1);
			expect(mockEmitDicePoolChanged).toHaveBeenCalledWith(
				actor,
				'fury',
				'Fury Dice',
				[2],
				[2, 4, 4],
			);
		});

		it('rollDie: announces nothing when no die landed in the pool', async () => {
			mockRollDieIntoPool
				.mockResolvedValueOnce({ applied: false, face: 3 })
				.mockResolvedValueOnce({ applied: false, face: 1 });
			const actor = makeActor(3);
			await runAndGetNode(actor, poolNode({ poolType: 'dice', action: 'rollDie', value: 2 }));

			expect(mockEmitDicePoolChanged).not.toHaveBeenCalled();
		});

		it('rollDie: continues rolling even when the pool fills up so all rolls are surfaced (player decides what to keep)', async () => {
			// Old behavior was to short-circuit on the first at-max return; that
			// hid roll outcomes from the player. RAW: "roll as normal and
			// decide which ones to keep" so every die must be rolled and
			// every face surfaced in the result for the chat card to display.
			mockRollDieIntoPool
				.mockResolvedValueOnce({ applied: true, face: 3 })
				.mockResolvedValueOnce({ applied: false, face: 2 })
				.mockResolvedValueOnce({ applied: false, face: 4 });
			const actor = makeActor(3);
			const out = await runAndGetNode(
				actor,
				poolNode({ poolType: 'dice', action: 'rollDie', value: 3 }),
			);

			expect(mockRollDieIntoPool).toHaveBeenCalledTimes(3);
			expect(out.result?.rolledFaces).toEqual([3, 2, 4]);
		});

		it('rollDie: at-max rolls are surfaced in rolledFaces so the chat card can show them (RAW Rage: "roll as normal and decide which ones to keep")', async () => {
			mockRollDieIntoPool
				.mockResolvedValueOnce({ applied: false, face: 3 })
				.mockResolvedValueOnce({ applied: false, face: 1 });
			const actor = makeActor(3);
			const out = await runAndGetNode(
				actor,
				poolNode({ poolType: 'dice', action: 'rollDie', value: 2 }),
			);

			expect(out.result?.applied).toBe(false);
			expect(out.result?.rolledFaces).toEqual([3, 1]);
		});

		it('rollPool: invokes rollPoolFresh exactly once', async () => {
			const actor = makeActor(3);
			await runAndGetNode(actor, poolNode({ poolType: 'dice', action: 'rollPool', value: 0 }));

			expect(mockRollPoolFresh).toHaveBeenCalledTimes(1);
			expect(mockRollDieIntoPool).not.toHaveBeenCalled();
		});

		it('rollDie/rollPool: defaults suppressChat to false (helper posts chat unless opted out)', async () => {
			// Effects without the opt-in keep posting a standalone roll card,
			// so the existing behavior for non-Rage features is unchanged.
			const actor = makeActor(3);

			await runAndGetNode(actor, poolNode({ poolType: 'dice', action: 'rollDie', value: 1 }));
			expect(mockRollDieIntoPool).toHaveBeenCalledWith(
				actor,
				'fury',
				expect.objectContaining({ suppressChat: false }),
			);

			await runAndGetNode(actor, poolNode({ poolType: 'dice', action: 'rollPool', value: 0 }));
			expect(mockRollPoolFresh).toHaveBeenCalledWith(
				actor,
				'fury',
				expect.objectContaining({ suppressChat: false }),
			);
		});

		it('rollDie/rollPool: forwards suppressChat=true when set on the node (Rage opts in)', async () => {
			// Features whose activation card already shows rolledFaces set
			// suppressChat on the effect node to avoid a duplicate roll card.
			const actor = makeActor(3);

			await runAndGetNode(
				actor,
				poolNode({ poolType: 'dice', action: 'rollDie', value: 1, suppressChat: true }),
			);
			expect(mockRollDieIntoPool).toHaveBeenCalledWith(
				actor,
				'fury',
				expect.objectContaining({ suppressChat: true }),
			);

			await runAndGetNode(
				actor,
				poolNode({ poolType: 'dice', action: 'rollPool', value: 0, suppressChat: true }),
			);
			expect(mockRollPoolFresh).toHaveBeenCalledWith(
				actor,
				'fury',
				expect.objectContaining({ suppressChat: true }),
			);
		});

		it('clear: invokes setPoolFaces with []', async () => {
			const actor = makeActor(3);
			await runAndGetNode(actor, poolNode({ poolType: 'dice', action: 'clear' }));

			expect(mockSetPoolFaces).toHaveBeenCalledWith(actor, 'fury', []);
		});

		it('fillCount on dice pool: not meaningful, marks invalidAction', async () => {
			const actor = makeActor(3);
			const out = await runAndGetNode(
				actor,
				poolNode({ poolType: 'dice', action: 'fillCount', value: 2 }),
			);

			expect(out.result?.applied).toBe(false);
			expect(out.result?.skipReason).toBe('invalidAction');
			expect(mockRollDieIntoPool).not.toHaveBeenCalled();
		});
	});

	describe('charge pools', () => {
		it('fillCount: invokes adjustPool with add mode', async () => {
			const actor = makeActor(3);
			await runAndGetNode(
				actor,
				poolNode({
					poolType: 'charge',
					action: 'fillCount',
					poolIdentifier: 'combat-dice',
					value: 3,
				}),
			);

			expect(mockAdjustPool).toHaveBeenCalledWith(actor, 'combat-dice', 'add', 3);
		});

		it('fillCount on an actor-scope pool shows the count of that pool', async () => {
			const pools = {
				'actor:salves': { identifier: 'salves', label: 'Healing Salves', current: 0, max: 3 },
			};
			const actor = makeActor(3, {
				flags: { [SYSTEM_ID]: { chargePools: pools } },
			});
			mockAdjustPool.mockImplementation(async () => {
				pools['actor:salves'].current = 3;
				return true;
			});
			const out = await runAndGetNode(
				actor,
				poolNode({
					poolType: 'charge',
					action: 'fillCount',
					poolIdentifier: 'actor:salves',
					value: 99,
				}),
			);

			expect(out.result).toMatchObject({
				applied: true,
				poolLabel: 'Healing Salves',
				previousCount: 0,
				newCount: 3,
			});
		});

		it('clear: invokes adjustPool with set mode and value 0', async () => {
			const actor = makeActor(3);
			await runAndGetNode(
				actor,
				poolNode({
					poolType: 'charge',
					action: 'clear',
					poolIdentifier: 'combat-dice',
				}),
			);

			expect(mockAdjustPool).toHaveBeenCalledWith(actor, 'combat-dice', 'set', 0);
		});

		it('rollDie on charge pool: not meaningful, marks invalidAction', async () => {
			const actor = makeActor(3);
			const out = await runAndGetNode(
				actor,
				poolNode({ poolType: 'charge', action: 'rollDie', value: 1 }),
			);

			expect(out.result?.applied).toBe(false);
			expect(out.result?.skipReason).toBe('invalidAction');
			expect(mockAdjustPool).not.toHaveBeenCalled();
		});
	});

	describe('predicate gating', () => {
		it('skips when predicate level.min is not satisfied', async () => {
			const actor = makeActor(2);
			const out = await runAndGetNode(
				actor,
				poolNode({
					poolType: 'dice',
					action: 'rollDie',
					predicate: { level: { min: 5 } },
				}),
			);

			expect(out.result?.applied).toBe(false);
			expect(out.result?.skipReason).toBe('predicate');
			expect(mockRollDieIntoPool).not.toHaveBeenCalled();
		});

		it('runs when predicate is satisfied', async () => {
			const actor = makeActor(7);
			await runAndGetNode(
				actor,
				poolNode({
					poolType: 'dice',
					action: 'rollDie',
					predicate: { level: { min: 5 } },
				}),
			);

			expect(mockRollDieIntoPool).toHaveBeenCalledTimes(1);
		});

		it('empty predicate always runs', async () => {
			const actor = makeActor(1);
			await runAndGetNode(actor, poolNode({ poolType: 'dice', action: 'rollDie', predicate: {} }));

			expect(mockRollDieIntoPool).toHaveBeenCalledTimes(1);
		});
	});

	describe('missing actor', () => {
		it('marks noActor and does not invoke helpers', async () => {
			const out = await runAndGetNode(null, poolNode({ poolType: 'dice', action: 'rollDie' }));

			expect(out.result?.applied).toBe(false);
			expect(out.result?.skipReason).toBe('noActor');
			expect(mockRollDieIntoPool).not.toHaveBeenCalled();
		});
	});

	describe('in an item use', () => {
		it('rolls into the pool with no card of its own and puts a line on the item card', async () => {
			const { openActivationEvents } = await import('../../utils/chat/activationEvents.js');
			const actor = makeActor(3, {
				uuid: 'Actor.in-use',
				flags: { [SYSTEM_ID]: { dicePools: { 'actor:fury': { label: 'Fury Dice', faces: [] } } } },
			});
			const use = openActivationEvents(actor);
			const manager = buildManager(actor, [
				poolNode({ poolType: 'dice', action: 'rollDie', value: 1, poolIdentifier: 'actor:fury' }),
			]);
			await manager.getData();
			await manager.applyDeferredPoolNodes(new UseReceipt(null), use);

			expect(mockRollDieIntoPool).toHaveBeenCalledWith(
				actor,
				'actor:fury',
				expect.objectContaining({ suppressChat: true }),
			);
			expect(use?.take()).toEqual([
				expect.objectContaining({
					kind: 'poolRoll',
					text: {
						key: 'NIMBLE.chat.events.poolRoll.text',
						data: { pool: 'Fury Dice', faces: '4' },
					},
				}),
			]);
			use?.close();
		});

		it('adds no line for a node that already shows its roll on the card', async () => {
			const { openActivationEvents } = await import('../../utils/chat/activationEvents.js');
			const actor = makeActor(3, { uuid: 'Actor.suppressed' });
			const use = openActivationEvents(actor);
			const manager = buildManager(actor, [
				poolNode({ poolType: 'dice', action: 'rollDie', value: 1, suppressChat: true }),
			]);
			await manager.getData();
			await manager.applyDeferredPoolNodes(new UseReceipt(null), use);

			expect(use?.take()).toEqual([]);
			use?.close();
		});
	});
});
