import { beforeEach, describe, expect, it, vi } from 'vitest';

const { applyEncounterRefillMock } = vi.hoisted(() => ({
	applyEncounterRefillMock: vi.fn(async () => undefined),
}));

vi.mock('#utils/dicePool/dicePoolRefill.js', () => ({
	applyEncounterRefill: applyEncounterRefillMock,
}));

type HookCallback = (...args: unknown[]) => unknown;
type HookCallbackMap = Map<string, HookCallback>;

function captureHooks(): HookCallbackMap {
	const hooks = new Map<string, HookCallback>();
	(globalThis as unknown as { Hooks: { on: ReturnType<typeof vi.fn> } }).Hooks = {
		on: vi.fn((event: string, callback: HookCallback) => {
			hooks.set(event, callback);
			return 1;
		}),
	};
	return hooks;
}

function createCharacterActor(id: string) {
	return { id, type: 'character' } as Actor.Implementation;
}

function createCombat(combatId: string, actor: Actor.Implementation): Combat {
	return {
		id: combatId,
		combatants: { contents: [{ actor }], size: 1 },
	} as unknown as Combat;
}

const gameStub = globalThis as unknown as {
	game: { user: { id: string; isGM: boolean } | null; users: { activeGM?: { id: string } } };
};

describe('registerEncounterEndTriggerHooks', () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
		gameStub.game.user = { id: 'gm', isGM: true };
		gameStub.game.users = { activeGM: { id: 'gm' } };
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
	});

	it('registers both updateCombat and deleteCombat hooks', async () => {
		const hooks = captureHooks();
		const { registerEncounterEndTriggerHooks } = await import('../encounterEndTrigger.js');
		registerEncounterEndTriggerHooks();

		expect(hooks.get('updateCombat')).toBeDefined();
		expect(hooks.get('deleteCombat')).toBeDefined();
	});

	it('fires encounterEnd on combat end transition (started: false)', async () => {
		const hooks = captureHooks();
		const { registerEncounterEndTriggerHooks } = await import('../encounterEndTrigger.js');
		registerEncounterEndTriggerHooks();

		const actor = createCharacterActor('character-1');
		const combat = createCombat('combat-1', actor);
		hooks.get('updateCombat')?.(combat, { started: false });

		expect(applyEncounterRefillMock).toHaveBeenCalledTimes(1);
		expect(applyEncounterRefillMock).toHaveBeenCalledWith(actor, 'encounterEnd');
	});

	it('refills on the active GM only, not on the client of a player', async () => {
		const hooks = captureHooks();
		const { registerEncounterEndTriggerHooks } = await import('../encounterEndTrigger.js');
		registerEncounterEndTriggerHooks();
		gameStub.game.user = { id: 'player', isGM: false };

		const combat = createCombat('combat-7', createCharacterActor('character-7'));
		hooks.get('updateCombat')?.(combat, { started: false });
		hooks.get('deleteCombat')?.(combat);

		expect(applyEncounterRefillMock).not.toHaveBeenCalled();
	});

	it('does not double-fire when updateCombat is followed by deleteCombat', async () => {
		const hooks = captureHooks();
		const { registerEncounterEndTriggerHooks } = await import('../encounterEndTrigger.js');
		registerEncounterEndTriggerHooks();

		const actor = createCharacterActor('character-2');
		const combat = createCombat('combat-2', actor);
		hooks.get('updateCombat')?.(combat, { started: false });
		hooks.get('deleteCombat')?.(combat);

		expect(applyEncounterRefillMock).toHaveBeenCalledTimes(1);
	});

	it('fires on deleteCombat alone as fallback', async () => {
		const hooks = captureHooks();
		const { registerEncounterEndTriggerHooks } = await import('../encounterEndTrigger.js');
		registerEncounterEndTriggerHooks();

		const actor = createCharacterActor('character-3');
		const combat = createCombat('combat-3', actor);
		hooks.get('deleteCombat')?.(combat);

		expect(applyEncounterRefillMock).toHaveBeenCalledTimes(1);
		expect(applyEncounterRefillMock).toHaveBeenCalledWith(actor, 'encounterEnd');
	});

	it('does not end marks: a marker ends by its own Lasts Until', async () => {
		const hooks = captureHooks();
		const { registerEncounterEndTriggerHooks } = await import('../encounterEndTrigger.js');
		registerEncounterEndTriggerHooks();
		const setFlag = vi.fn(async () => undefined);
		const actor = {
			...createCharacterActor('character-6'),
			getFlag: vi.fn(() => ({ quarry: [{ actorUuid: 'Actor.goblin' }] })),
			setFlag,
		} as unknown as Actor.Implementation;

		hooks.get('deleteCombat')?.(createCombat('combat-6', actor));

		expect(applyEncounterRefillMock).toHaveBeenCalledWith(actor, 'encounterEnd');
		expect(setFlag).not.toHaveBeenCalled();
	});

	it('ignores updateCombat changes that are not end transitions', async () => {
		const hooks = captureHooks();
		const { registerEncounterEndTriggerHooks } = await import('../encounterEndTrigger.js');
		registerEncounterEndTriggerHooks();

		const actor = createCharacterActor('character-4');
		const combat = createCombat('combat-4', actor);
		hooks.get('updateCombat')?.(combat, { round: 3 });

		expect(applyEncounterRefillMock).not.toHaveBeenCalled();
	});

	it('skips non-character combatants', async () => {
		const hooks = captureHooks();
		const { registerEncounterEndTriggerHooks } = await import('../encounterEndTrigger.js');
		registerEncounterEndTriggerHooks();

		const npc = { id: 'npc-1', type: 'npc' } as Actor.Implementation;
		const combat = {
			id: 'combat-5',
			combatants: { contents: [{ actor: npc }], size: 1 },
		} as unknown as Combat;
		hooks.get('deleteCombat')?.(combat);

		expect(applyEncounterRefillMock).not.toHaveBeenCalled();
	});

	it('does not throw on empty combatant list', async () => {
		const hooks = captureHooks();
		const { registerEncounterEndTriggerHooks } = await import('../encounterEndTrigger.js');
		registerEncounterEndTriggerHooks();

		const combat = {
			id: 'combat-6',
			combatants: { contents: [], size: 0 },
		} as unknown as Combat;

		expect(() => hooks.get('deleteCombat')?.(combat)).not.toThrow();
		expect(applyEncounterRefillMock).not.toHaveBeenCalled();
	});
});
