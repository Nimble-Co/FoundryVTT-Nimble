import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
	applyEncounterRecoveryMock,
	applyRestRecoveryMock,
	isChargePoolFlagUpdateMock,
	refillTurnPoolsMock,
	syncActorPoolsMock,
} = vi.hoisted(() => ({
	applyEncounterRecoveryMock: vi.fn(async () => undefined),
	applyRestRecoveryMock: vi.fn(async () => undefined),
	isChargePoolFlagUpdateMock: vi.fn(() => false),
	refillTurnPoolsMock: vi.fn(async () => undefined),
	syncActorPoolsMock: vi.fn(async () => undefined),
}));

vi.mock('#utils/chargePool/chargePoolRecover.js', () => ({
	applyRestRecovery: applyRestRecoveryMock,
	applyEncounterRecovery: applyEncounterRecoveryMock,
	refillTurnPools: refillTurnPoolsMock,
}));

vi.mock('#utils/chargePool/chargePoolSync.js', () => ({
	isChargePoolFlagUpdate: isChargePoolFlagUpdateMock,
	syncActorPools: syncActorPoolsMock,
}));

vi.mock('#utils/localize.js', () => ({
	default: (key: string) => key,
}));

type HookCallback = (...args: unknown[]) => unknown;
type HookCallbackMap = Map<string, HookCallback>;

function captureHooks(): HookCallbackMap {
	const hooks = new Map<string, HookCallback>();
	(globalThis as unknown as { Hooks: { on: ReturnType<typeof vi.fn> } }).Hooks = {
		on: vi.fn((event: string, callback: HookCallback) => {
			const earlier = hooks.get(event);
			hooks.set(event, (...args) => {
				earlier?.(...args);
				return callback(...args);
			});
			return 1;
		}),
	};
	return hooks;
}

function createActor(id: string, type: string = 'character') {
	return { id, type } as Actor.Implementation;
}

function createCombat(combatId: string, actor: Actor.Implementation, started: boolean): Combat {
	return {
		id: combatId,
		started,
		round: started ? 1 : 0,
		combatants: {
			contents: [{ actor }],
			size: 1,
		},
	} as unknown as Combat;
}

describe('registerChargeSystemHooks encounter recovery hooks', () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
		(globalThis as unknown as { ui: { notifications: { error: ReturnType<typeof vi.fn> } } }).ui = {
			notifications: {
				error: vi.fn(),
			},
		};
		const getProperty = foundry.utils.getProperty;
		(
			globalThis as unknown as {
				foundry: {
					utils: {
						getProperty: typeof foundry.utils.getProperty;
						hasProperty: typeof foundry.utils.hasProperty;
					};
				};
			}
		).foundry = {
			utils: {
				getProperty,
				hasProperty: ((object: unknown, path: string) =>
					typeof object === 'object' && object !== null
						? getProperty(object, path) !== undefined
						: false) as unknown as typeof foundry.utils.hasProperty,
			},
		};
		(globalThis as unknown as { game: Record<string, unknown> }).game = {
			combat: null,
			user: { id: 'gm', isGM: true },
			users: { activeGM: { id: 'gm' } },
		};
	});

	it.each([
		['a player', { id: 'player', isGM: false }],
		['a second GM', { id: 'gm-2', isGM: true }],
	])('applies no encounter recovery on the client of %s', async (_who, user) => {
		(globalThis as unknown as { game: Record<string, unknown> }).game.user = user;
		const hooks = captureHooks();
		const registerChargeSystemHooks = (await import('../chargeSystem.js')).default;
		registerChargeSystemHooks();

		const actor = createActor('actor-5');
		hooks.get('updateCombat')?.(createCombat('combat-5', actor, false), { started: false });
		hooks.get('deleteCombat')?.(createCombat('combat-6', actor, false));
		(globalThis as unknown as { game: { combat: Combat } }).game.combat = createCombat(
			'combat-7',
			actor,
			true,
		);
		hooks.get('combatStart')?.();

		expect(applyEncounterRecoveryMock).not.toHaveBeenCalled();
	});

	it('does not apply encounter-end recovery on pre-start combat updates', async () => {
		const hooks = captureHooks();
		const registerChargeSystemHooks = (await import('../chargeSystem.js')).default;
		registerChargeSystemHooks();

		const updateCombatHook = hooks.get('updateCombat');
		expect(updateCombatHook).toBeDefined();

		const actor = createActor('actor-1');
		const combat = createCombat('combat-1', actor, false);
		updateCombatHook?.(combat, { round: 0 });

		expect(applyEncounterRecoveryMock).not.toHaveBeenCalled();
	});

	it('applies encounter-end recovery exactly once on combat end transition', async () => {
		const hooks = captureHooks();
		const registerChargeSystemHooks = (await import('../chargeSystem.js')).default;
		registerChargeSystemHooks();

		const updateCombatHook = hooks.get('updateCombat');
		expect(updateCombatHook).toBeDefined();

		const actor = createActor('actor-2');
		const combat = createCombat('combat-2', actor, false);
		updateCombatHook?.(combat, { started: false });

		expect(applyEncounterRecoveryMock).toHaveBeenCalledTimes(1);
		expect(applyEncounterRecoveryMock).toHaveBeenCalledWith(actor, 'encounterEnd');
	});

	it('does not double-apply encounter-end recovery when combat is later deleted', async () => {
		const hooks = captureHooks();
		const registerChargeSystemHooks = (await import('../chargeSystem.js')).default;
		registerChargeSystemHooks();

		const updateCombatHook = hooks.get('updateCombat');
		const deleteCombatHook = hooks.get('deleteCombat');
		expect(updateCombatHook).toBeDefined();
		expect(deleteCombatHook).toBeDefined();

		const actor = createActor('actor-3');
		const combat = createCombat('combat-3', actor, false);
		updateCombatHook?.(combat, { started: false });
		deleteCombatHook?.(combat);

		expect(applyEncounterRecoveryMock).toHaveBeenCalledTimes(1);
		expect(applyEncounterRecoveryMock).toHaveBeenCalledWith(actor, 'encounterEnd');
	});

	it('keeps deleteCombat as fallback when no end transition update was received', async () => {
		const hooks = captureHooks();
		const registerChargeSystemHooks = (await import('../chargeSystem.js')).default;
		registerChargeSystemHooks();

		const deleteCombatHook = hooks.get('deleteCombat');
		expect(deleteCombatHook).toBeDefined();

		const actor = createActor('actor-4');
		const combat = createCombat('combat-4', actor, false);
		deleteCombatHook?.(combat);

		expect(applyEncounterRecoveryMock).toHaveBeenCalledTimes(1);
		expect(applyEncounterRecoveryMock).toHaveBeenCalledWith(actor, 'encounterEnd');
	});

	it('refills the 1/round pools of each hero after the encounter start recovery', async () => {
		const order: string[] = [];
		applyEncounterRecoveryMock.mockImplementationOnce(async () => {
			order.push('encounterStart');
		});
		refillTurnPoolsMock.mockImplementationOnce(async () => {
			order.push('refill');
		});
		const hooks = captureHooks();
		const registerChargeSystemHooks = (await import('../chargeSystem.js')).default;
		registerChargeSystemHooks();

		const actor = createActor('actor-8');
		(globalThis as unknown as { game: { combat: Combat } }).game.combat = createCombat(
			'combat-8',
			actor,
			false,
		);
		hooks.get('combatStart')?.();

		await vi.waitFor(() => expect(order).toEqual(['encounterStart', 'refill']));
		expect(refillTurnPoolsMock).toHaveBeenCalledWith(actor);
	});

	it('refills the 1/round pools of a hero who joins a started combat', async () => {
		const hooks = captureHooks();
		const registerChargeSystemHooks = (await import('../chargeSystem.js')).default;
		registerChargeSystemHooks();

		const actor = createActor('actor-9');
		hooks.get('createCombatant')?.({ actor, combat: createCombat('combat-9', actor, false) });
		expect(refillTurnPoolsMock).not.toHaveBeenCalled();

		hooks.get('createCombatant')?.({ actor, combat: createCombat('combat-9', actor, true) });
		expect(refillTurnPoolsMock).toHaveBeenCalledWith(actor);
	});
});
