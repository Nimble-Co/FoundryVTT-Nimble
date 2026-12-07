import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getTestGlobals } from '../../../../tests/helpers.js';
import { createHasPropertyMock, createHookCapture } from '../../../../tests/mocks/combat.js';

const { applyRecovery } = vi.hoisted(() => ({ applyRecovery: vi.fn() }));

vi.mock('../../../utils/chargePool/chargePoolRecover.js', () => ({
	applyRecoveryToActorIfEligible: applyRecovery,
}));

type WoundHook = (actor: unknown, changes: unknown, options: unknown) => void;

function globals() {
	return getTestGlobals<{
		game: { user: { id: string; isGM: boolean } | null };
		Hooks: { on: unknown };
		foundry: { utils: { hasProperty: unknown } };
	}>();
}

function actor(type: string, wounds: number) {
	return { id: 'actor-1', type, system: { attributes: { wounds: { value: wounds, max: 6 } } } };
}

function recordedWounds(wounds: number) {
	return { nimble: { previousWounds: wounds } };
}

async function registeredHook(): Promise<WoundHook> {
	const callbacks = createHookCapture(globals().Hooks.on as never);
	const { registerWoundTriggerHooks } = await import('../woundTrigger.js');
	registerWoundTriggerHooks();
	return callbacks.get('updateActor') as WoundHook;
}

describe('registerWoundTriggerHooks', () => {
	beforeEach(() => {
		vi.resetModules();
		applyRecovery.mockClear();
		globals().game.user = { id: 'gm', isGM: true };
		globals().foundry.utils.hasProperty = createHasPropertyMock();
	});

	it('applies the wound trigger when the character gained a Wound', async () => {
		const hook = await registeredHook();
		const woundedActor = actor('character', 2);

		hook(woundedActor, { system: { attributes: { wounds: { value: 2 } } } }, recordedWounds(1));

		expect(applyRecovery).toHaveBeenCalledTimes(1);
		expect(applyRecovery).toHaveBeenCalledWith(woundedActor, 'onWound');
	});

	it('applies the trigger once for each Wound of one update', async () => {
		const hook = await registeredHook();

		hook(actor('character', 3), {}, recordedWounds(1));
		await vi.waitFor(() => expect(applyRecovery).toHaveBeenCalledTimes(2));
	});

	it('does nothing when no Wound was gained', async () => {
		const hook = await registeredHook();

		hook(actor('character', 1), {}, recordedWounds(1));
		hook(actor('character', 0), {}, recordedWounds(1));
		hook(actor('character', 2), {}, {});

		expect(applyRecovery).not.toHaveBeenCalled();
	});

	it('only applies on the active GM', async () => {
		globals().game.user = { id: 'player', isGM: false };
		const hook = await registeredHook();

		hook(actor('character', 2), {}, recordedWounds(1));

		expect(applyRecovery).not.toHaveBeenCalled();
	});

	it('offers an onWound free move once for each Wound gained', async () => {
		const hook = await registeredHook();
		const offerOnWound = vi.fn(async () => undefined);
		const wounded = {
			...actor('character', 3),
			rules: [
				{ type: 'freeMove', trigger: 'onWound', offerOnWound },
				{ type: 'freeMove', trigger: 'onTurnStart', offerOnWound },
			],
		};

		hook(wounded, {}, recordedWounds(1));

		await vi.waitFor(() => expect(offerOnWound).toHaveBeenCalledTimes(2));
	});

	it('ignores actors that are not characters', async () => {
		const hook = await registeredHook();

		hook(actor('npc', 2), {}, recordedWounds(1));

		expect(applyRecovery).not.toHaveBeenCalled();
	});
});
