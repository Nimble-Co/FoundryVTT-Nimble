import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getTestGlobals } from '../../../../tests/helpers.js';
import { createHasPropertyMock, createHookCapture } from '../../../../tests/mocks/combat.js';

const { applyRecovery } = vi.hoisted(() => ({ applyRecovery: vi.fn() }));

vi.mock('../../../utils/chargePool/chargePoolRecover.js', () => ({
	applyRecoveryToActorIfEligible: applyRecovery,
}));

type Hook = (...args: unknown[]) => void;

function globals() {
	return getTestGlobals<{
		game: {
			combat: unknown;
			user: { id: string; isGM: boolean } | null;
			users: { activeGM?: { id: string } | null } | undefined;
		};
		foundry: { utils: { hasProperty: unknown } };
		Hooks: { on: unknown };
	}>();
}

function hero(hp: number) {
	return { id: 'hero', type: 'character', system: { attributes: { hp: { value: hp, max: 20 } } } };
}

const hpTo = (hp: number) => ({ system: { attributes: { hp: { value: hp } } } });

async function registered(): Promise<Map<string, Hook>> {
	const callbacks = createHookCapture(globals().Hooks.on as never) as Map<string, Hook>;
	const { registerBloodiedTriggerHooks } = await import('../bloodiedTrigger.js');
	registerBloodiedTriggerHooks();
	return callbacks;
}

function startCombat(hooks: Map<string, Hook>) {
	const combat = { id: 'combat-1', started: true };
	globals().game.combat = combat;
	hooks.get('combatStart')?.(combat);
	return combat;
}

describe('registerBloodiedTriggerHooks', () => {
	beforeEach(() => {
		vi.resetModules();
		applyRecovery.mockClear();
		globals().foundry.utils.hasProperty = createHasPropertyMock();
		globals().game.user = { id: 'gm', isGM: true };
		globals().game.users = { activeGM: { id: 'gm' } };
		globals().game.combat = null;
	});

	it('recovers once when a hero becomes Bloodied in an encounter', async () => {
		const hooks = await registered();
		startCombat(hooks);
		const actor = hero(5);

		hooks.get('updateActor')?.(actor, hpTo(5), {});
		hooks.get('updateActor')?.(actor, hpTo(4), {});

		expect(applyRecovery).toHaveBeenCalledTimes(1);
		expect(applyRecovery).toHaveBeenCalledWith(actor, 'onBloodied');
	});

	it('recovers nothing on a client that is not the active GM', async () => {
		globals().game.user = { id: 'player', isGM: false };
		const hooks = await registered();
		startCombat(hooks);

		hooks.get('updateActor')?.(hero(5), hpTo(5), {});

		expect(applyRecovery).not.toHaveBeenCalled();
	});

	it('recovers nothing outside an encounter', async () => {
		const hooks = await registered();

		hooks.get('updateActor')?.(hero(5), hpTo(5), {});

		expect(applyRecovery).not.toHaveBeenCalled();
	});
});
