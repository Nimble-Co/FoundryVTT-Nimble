import { beforeEach, describe, expect, it, vi } from 'vitest';
import { wolfForm } from '../../../../tests/fixtures/actorTransformation.js';
import { flushAsync, getTestGlobals } from '../../../../tests/helpers.js';
import {
	type CombatDefeatSyncTestGlobals,
	createHasPropertyMock,
	createHookCapture,
	createMockCombatActor,
} from '../../../../tests/mocks/combat.js';
import { UNUSABLE_REASON } from '../../../utils/actorTransformation/unusableReason.js';

function globals() {
	return getTestGlobals<CombatDefeatSyncTestGlobals>();
}

describe('registerCombatantHealthStateSync', () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();

		globals().game.user = { isGM: true };
		globals().game.combats = { contents: [] };
		globals().foundry.utils.hasProperty = createHasPropertyMock();
	});

	it('toggles bloodied on for actors at or below half HP', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
			.default;
		registerCombatantHealthStateSync();

		const actor = createMockCombatActor({ type: 'npc', hp: 5, hpMax: 10 });

		const updateActor = callbacks.get('updateActor');
		updateActor?.(actor, { system: { attributes: { hp: { value: 5 } } } });
		await flushAsync();

		expect(actor.toggleStatusEffect).toHaveBeenCalledWith('bloodied', {
			active: true,
			overlay: false,
		});
		// Last Stand is never auto-toggled by sync (one-way, set only via tryEnterLastStand).
		expect(actor.toggleStatusEffect).not.toHaveBeenCalledWith('lastStand', expect.anything());
	});

	it('toggles bloodied off when healed above half HP', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
			.default;
		registerCombatantHealthStateSync();

		const actor = createMockCombatActor({ type: 'npc', hp: 8, hpMax: 10 });

		const updateActor = callbacks.get('updateActor');
		updateActor?.(actor, { system: { attributes: { hp: { value: 8 } } } });
		await flushAsync();

		expect(actor.toggleStatusEffect).toHaveBeenCalledWith('bloodied', {
			active: false,
			overlay: false,
		});
	});

	it('follows a change of the prepared maximum HP, with no change of the stored HP', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
			.default;
		const { preparedMaxHpOption } = await import('../../../utils/actor/preparedMaxHpOption.js');
		registerCombatantHealthStateSync();

		const actor = createMockCombatActor({ type: 'character', hp: 8, hpMax: 35 });

		callbacks.get('updateActor')?.(actor, { flags: {} }, preparedMaxHpOption());
		await flushAsync();

		expect(actor.toggleStatusEffect).toHaveBeenCalledWith('bloodied', {
			active: true,
			overlay: false,
		});
	});

	it('enters Last Stand when HP hits 0 with lastStandHp configured', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
			.default;
		registerCombatantHealthStateSync();

		const activateLastStandFeature = vi.fn().mockResolvedValue(null);
		const actor = Object.assign(
			createMockCombatActor({
				type: 'soloMonster',
				hp: 0,
				hpMax: 320,
				lastStandHp: 180,
			}),
			{ activateLastStandFeature },
		);

		const updateActor = callbacks.get('updateActor');
		updateActor?.(actor, { system: { attributes: { hp: { value: 0 } } } });
		await flushAsync();

		expect(actor.update).toHaveBeenCalledWith({
			'system.attributes.hp.value': 180,
		});
		expect(actor.toggleStatusEffect).toHaveBeenCalledWith('lastStand', {
			active: true,
			overlay: false,
		});
		expect(actor.toggleStatusEffect).toHaveBeenCalledWith('dying', {
			active: true,
			overlay: false,
		});
		expect(activateLastStandFeature).toHaveBeenCalledWith({
			visibilityMode: 'gmroll',
			hostCardId: null,
		});
	});

	describe('Last Stand in a Form', () => {
		async function atZeroHp(actor: ReturnType<typeof createMockCombatActor>) {
			const callbacks = createHookCapture(globals().Hooks.on);
			(await import('../combatantHealthStateSync.js')).default();
			callbacks.get('updateActor')?.(actor, { system: { attributes: { hp: { value: 0 } } } });
			await flushAsync();
		}

		it("puts a hero in Last Stand with the Last Stand of its Form's creature", async () => {
			const hero = createMockCombatActor({ type: 'character', hp: 0, hpMax: 20, lastStandHp: 8 });
			const form = wolfForm();
			for (const item of hero.items as unknown as { flags?: object }[]) {
				item.flags = { nimble: { form: form.id } };
			}
			Object.assign(hero, { effects: [form] });

			await atZeroHp(hero);

			expect(hero.update).toHaveBeenCalledWith({ 'system.attributes.hp.value': 8 });
		});

		it('does not use the Last Stand of a monster whose own abilities are Unusable', async () => {
			const monster = createMockCombatActor({
				type: 'soloMonster',
				hp: 0,
				hpMax: 320,
				lastStandHp: 180,
			});
			for (const item of monster.items as unknown as { unusable?: string }[]) {
				item.unusable = UNUSABLE_REASON;
			}

			await atZeroHp(monster);

			expect(monster.update).not.toHaveBeenCalled();
			expect(monster.toggleStatusEffect).not.toHaveBeenCalledWith('lastStand', expect.anything());
		});
	});

	it('names the card whose Apply Damage brought the monster to 0 HP', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
			.default;
		const { damageCardOption } = await import('../../../utils/damage/damageCard.js');
		registerCombatantHealthStateSync();

		const activateLastStandFeature = vi.fn().mockResolvedValue(null);
		const actor = Object.assign(
			createMockCombatActor({ type: 'soloMonster', hp: 0, hpMax: 320, lastStandHp: 180 }),
			{ activateLastStandFeature },
		);

		callbacks.get('updateActor')?.(
			actor,
			{ system: { attributes: { hp: { value: 0 } } } },
			damageCardOption('attack-card'),
		);
		await flushAsync();

		expect(activateLastStandFeature).toHaveBeenCalledWith({
			visibilityMode: 'gmroll',
			hostCardId: 'attack-card',
		});
	});

	it('names no card when the newest HP change during a sync came from no Apply Damage', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
			.default;
		const { damageCardOption } = await import('../../../utils/damage/damageCard.js');
		registerCombatantHealthStateSync();

		const activateLastStandFeature = vi.fn().mockResolvedValue(null);
		const actor = Object.assign(
			createMockCombatActor({ type: 'soloMonster', hp: 300, hpMax: 320, lastStandHp: 180 }),
			{ activateLastStandFeature },
		);
		let release = () => {};
		actor.toggleStatusEffect.mockImplementationOnce(
			() => new Promise<void>((resolve) => (release = resolve)),
		);
		const updateActor = callbacks.get('updateActor');
		const hpChange = { system: { attributes: { hp: { value: 0 } } } };

		updateActor?.(actor, hpChange);
		await flushAsync();
		updateActor?.(actor, hpChange, damageCardOption('old-card'));
		(actor.system.attributes.hp as { value: number }).value = 0;
		updateActor?.(actor, hpChange);
		release();
		await flushAsync();

		expect(activateLastStandFeature).toHaveBeenCalledWith({
			visibilityMode: 'gmroll',
			hostCardId: null,
		});
	});

	it('keeps the card of the newest HP change when the creature joins a combat during a sync', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
			.default;
		const { damageCardOption } = await import('../../../utils/damage/damageCard.js');
		registerCombatantHealthStateSync();

		const activateLastStandFeature = vi.fn().mockResolvedValue(null);
		const actor = Object.assign(
			createMockCombatActor({ type: 'soloMonster', hp: 300, hpMax: 320, lastStandHp: 180 }),
			{ activateLastStandFeature },
		);
		let release = () => {};
		actor.toggleStatusEffect.mockImplementationOnce(
			() => new Promise<void>((resolve) => (release = resolve)),
		);
		const hpChange = { system: { attributes: { hp: { value: 0 } } } };

		callbacks.get('updateActor')?.(actor, hpChange);
		await flushAsync();
		(actor.system.attributes.hp as { value: number }).value = 0;
		callbacks.get('updateActor')?.(actor, hpChange, damageCardOption('attack-card'));
		callbacks.get('createCombatant')?.({ actor });
		release();
		await flushAsync();

		expect(activateLastStandFeature).toHaveBeenCalledWith({
			visibilityMode: 'gmroll',
			hostCardId: 'attack-card',
		});
	});

	it('also applies bloodied on entry when lastStandHp is at or below half maxHp', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
			.default;
		registerCombatantHealthStateSync();

		// Mutate hp.value when actor.update is called so the post-heal bloodied check
		// sees the new value, mirroring real Foundry document update behavior.
		const actor = Object.assign(
			createMockCombatActor({
				type: 'soloMonster',
				hp: 0,
				hpMax: 320,
				lastStandHp: 100,
			}),
			{ activateLastStandFeature: vi.fn().mockResolvedValue(null) },
		);
		actor.update.mockImplementation(async (changes: Record<string, unknown>) => {
			const value = changes['system.attributes.hp.value'];
			if (typeof value === 'number') {
				(
					actor as unknown as { system: { attributes: { hp: { value: number } } } }
				).system.attributes.hp.value = value;
			}
		});

		const updateActor = callbacks.get('updateActor');
		updateActor?.(actor, { system: { attributes: { hp: { value: 0 } } } });
		await flushAsync();

		expect(actor.toggleStatusEffect).toHaveBeenCalledWith('lastStand', {
			active: true,
			overlay: false,
		});
		expect(actor.toggleStatusEffect).toHaveBeenCalledWith('bloodied', {
			active: true,
			overlay: false,
		});
	});

	it('does NOT apply bloodied on entry when lastStandHp is above half maxHp', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
			.default;
		registerCombatantHealthStateSync();

		const actor = Object.assign(
			createMockCombatActor({
				type: 'soloMonster',
				hp: 0,
				hpMax: 320,
				lastStandHp: 200,
			}),
			{ activateLastStandFeature: vi.fn().mockResolvedValue(null) },
		);
		actor.update.mockImplementation(async (changes: Record<string, unknown>) => {
			const value = changes['system.attributes.hp.value'];
			if (typeof value === 'number') {
				(
					actor as unknown as { system: { attributes: { hp: { value: number } } } }
				).system.attributes.hp.value = value;
			}
		});

		const updateActor = callbacks.get('updateActor');
		updateActor?.(actor, { system: { attributes: { hp: { value: 0 } } } });
		await flushAsync();

		expect(actor.toggleStatusEffect).toHaveBeenCalledWith('bloodied', {
			active: false,
			overlay: false,
		});
	});

	it('clamps the heal target to maxHp when lastStandHp exceeds it', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
			.default;
		registerCombatantHealthStateSync();

		const actor = Object.assign(
			createMockCombatActor({
				type: 'soloMonster',
				hp: 0,
				hpMax: 50,
				lastStandHp: 999,
			}),
			{ activateLastStandFeature: vi.fn().mockResolvedValue(null) },
		);

		const updateActor = callbacks.get('updateActor');
		updateActor?.(actor, { system: { attributes: { hp: { value: 0 } } } });
		await flushAsync();

		expect(actor.update).toHaveBeenCalledWith({
			'system.attributes.hp.value': 50,
		});
	});

	it('does NOT re-enter Last Stand once the status is already set', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
			.default;
		registerCombatantHealthStateSync();

		const activateLastStandFeature = vi.fn().mockResolvedValue(null);
		const actor = Object.assign(
			createMockCombatActor({
				type: 'soloMonster',
				hp: 0,
				hpMax: 320,
				lastStandHp: 180,
			}),
			{ statuses: new Set(['lastStand']), activateLastStandFeature },
		);

		const updateActor = callbacks.get('updateActor');
		updateActor?.(actor, { system: { attributes: { hp: { value: 0 } } } });
		await flushAsync();

		// No heal-back update, no chat re-fire.
		expect(actor.update).not.toHaveBeenCalled();
		expect(activateLastStandFeature).not.toHaveBeenCalled();
		// Bloodied sync still runs.
		expect(actor.toggleStatusEffect).toHaveBeenCalledWith(
			'bloodied',
			expect.objectContaining({ active: false }),
		);
	});

	it('keeps the Last Stand status while healing above the threshold (one-way)', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
			.default;
		registerCombatantHealthStateSync();

		const actor = Object.assign(
			createMockCombatActor({
				type: 'soloMonster',
				hp: 250,
				hpMax: 320,
				lastStandHp: 180,
			}),
			{ statuses: new Set(['lastStand']) },
		);

		const updateActor = callbacks.get('updateActor');
		updateActor?.(actor, { system: { attributes: { hp: { value: 250 } } } });
		await flushAsync();

		// Status is never auto-cleared. Bloodied is updated independently.
		expect(actor.toggleStatusEffect).not.toHaveBeenCalledWith('lastStand', expect.anything());
		expect(actor.toggleStatusEffect).toHaveBeenCalledWith('bloodied', {
			active: false,
			overlay: false,
		});
	});

	it('skips the bloodied toggle but still enters Last Stand when health-state automation is off', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
			.default;
		registerCombatantHealthStateSync();

		(globals().game as { settings?: { get: () => boolean } }).settings = { get: () => false };
		try {
			const activateLastStandFeature = vi.fn().mockResolvedValue(null);
			const actor = Object.assign(
				createMockCombatActor({
					type: 'soloMonster',
					hp: 0,
					hpMax: 320,
					lastStandHp: 180,
				}),
				{ activateLastStandFeature },
			);

			const updateActor = callbacks.get('updateActor');
			updateActor?.(actor, { system: { attributes: { hp: { value: 0 } } } });
			await flushAsync();

			// Last Stand entry is unconditional — it is a monster mechanic, not sync.
			expect(actor.toggleStatusEffect).toHaveBeenCalledWith('lastStand', {
				active: true,
				overlay: false,
			});
			expect(activateLastStandFeature).toHaveBeenCalledWith({
				visibilityMode: 'gmroll',
				hostCardId: null,
			});
			// The bloodied status sync is gated off.
			expect(actor.toggleStatusEffect).not.toHaveBeenCalledWith('bloodied', expect.anything());
		} finally {
			(globals().game as { settings?: unknown }).settings = undefined;
		}
	});

	it('coalesces concurrent firings into a single bloodied toggle', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
			.default;
		registerCombatantHealthStateSync();

		const actor = createMockCombatActor({ type: 'npc', hp: 5, hpMax: 10 });

		// Fire updateActor three times back-to-back synchronously, simulating cascading
		// hook firings that previously raced and produced duplicate Active Effects.
		const updateActor = callbacks.get('updateActor');
		updateActor?.(actor, { system: { attributes: { hp: { value: 5 } } } });
		updateActor?.(actor, { system: { attributes: { hp: { value: 5 } } } });
		updateActor?.(actor, { system: { attributes: { hp: { value: 5 } } } });
		await flushAsync();

		// Even with 3 concurrent invocations, the mutex serializes work — the bloodied
		// toggle runs once for the active state and may run once more from the dirty
		// re-run loop, but never 3+ times.
		const bloodiedCalls = actor.toggleStatusEffect.mock.calls.filter(
			(call) => call[0] === 'bloodied',
		);
		expect(bloodiedCalls.length).toBeLessThanOrEqual(2);
	});

	it('ignores actor updates that do not touch HP state inputs', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
			.default;
		registerCombatantHealthStateSync();

		const actor = createMockCombatActor({ type: 'npc', hp: 10, hpMax: 10 });

		const updateActor = callbacks.get('updateActor');
		updateActor?.(actor, { system: { details: { level: 2 } } });
		await flushAsync();

		expect(actor.toggleStatusEffect).not.toHaveBeenCalled();
	});

	describe('Dying on a hero', () => {
		type HeroState = { hp: number; wounds?: number; maxWounds?: number };

		async function registerSync() {
			const callbacks = createHookCapture(globals().Hooks.on);
			const { default: register } = await import('../combatantHealthStateSync.js');
			register();
			return callbacks;
		}

		function hero({ hp, wounds = 1, maxWounds = 6 }: HeroState) {
			return createMockCombatActor({
				type: 'character',
				hp,
				hpMax: 20,
				woundsValue: wounds,
				woundsMax: maxWounds,
			});
		}

		const hpChange = { system: { attributes: { hp: { value: 0 } } } };
		const woundChange = { system: { attributes: { wounds: { value: 6 } } } };

		it('is set when the hero is at 0 HP', async () => {
			const callbacks = await registerSync();
			const actor = hero({ hp: 0 });

			callbacks.get('updateActor')?.(actor, hpChange);
			await flushAsync();

			expect(actor.toggleStatusEffect).toHaveBeenCalledWith('dying', {
				active: true,
				overlay: false,
			});
		});

		it('is removed when the hero regains HP', async () => {
			const callbacks = await registerSync();
			const actor = hero({ hp: 1 });

			callbacks.get('updateActor')?.(actor, hpChange);
			await flushAsync();

			expect(actor.toggleStatusEffect).toHaveBeenCalledWith('dying', {
				active: false,
				overlay: false,
			});
		});

		it('is removed when the last Wound kills the hero, with no HP change', async () => {
			const callbacks = await registerSync();
			const actor = hero({ hp: 0, wounds: 6 });

			callbacks.get('updateActor')?.(actor, woundChange);
			await flushAsync();

			expect(actor.toggleStatusEffect).toHaveBeenCalledWith('dying', {
				active: false,
				overlay: false,
			});
		});

		it('is set on a hero already at 0 HP when a Wound lands', async () => {
			const callbacks = await registerSync();
			const actor = hero({ hp: 0, wounds: 3 });

			callbacks.get('updateActor')?.(actor, woundChange);
			await flushAsync();

			expect(actor.toggleStatusEffect).toHaveBeenCalledWith('dying', {
				active: true,
				overlay: false,
			});
		});

		it('follows a change to the bonus that sets max Wounds', async () => {
			const callbacks = await registerSync();
			const actor = hero({ hp: 0, wounds: 3, maxWounds: 3 });

			callbacks.get('updateActor')?.(actor, {
				system: { attributes: { wounds: { bonus: -3 } } },
			});
			await flushAsync();

			expect(actor.toggleStatusEffect).toHaveBeenCalledWith('dying', {
				active: false,
				overlay: false,
			});
		});

		it('is not set on a hero with no max HP', async () => {
			const callbacks = await registerSync();
			const actor = createMockCombatActor({
				type: 'character',
				hp: 0,
				hpMax: 0,
				woundsValue: 0,
				woundsMax: 6,
			});

			callbacks.get('createCombatant')?.({ actor });
			await flushAsync();

			expect(actor.toggleStatusEffect).toHaveBeenCalledWith('dying', {
				active: false,
				overlay: false,
			});
		});

		it('is set on each unlinked token of one base actor that drops at the same time', async () => {
			const callbacks = await registerSync();
			const [first, second] = ['Scene.s.Token.a.Actor.guard', 'Scene.s.Token.b.Actor.guard'].map(
				(uuid) =>
					Object.assign(
						createMockCombatActor({
							id: 'guard',
							type: 'character',
							hp: 0,
							hpMax: 20,
							woundsValue: 1,
							woundsMax: 6,
						}),
						{ uuid },
					),
			);

			callbacks.get('updateActor')?.(first, hpChange);
			callbacks.get('updateActor')?.(second, hpChange);
			await flushAsync();

			for (const actor of [first, second]) {
				expect(actor.toggleStatusEffect).toHaveBeenCalledWith('dying', {
					active: true,
					overlay: false,
				});
			}
		});

		it('is set when a hero at 0 HP joins a combat', async () => {
			const callbacks = await registerSync();
			const actor = hero({ hp: 0 });

			callbacks.get('createCombatant')?.({ actor });
			await flushAsync();

			expect(actor.toggleStatusEffect).toHaveBeenCalledWith('dying', {
				active: true,
				overlay: false,
			});
		});

		it('is left alone when health-state automation is off', async () => {
			const callbacks = await registerSync();
			const actor = hero({ hp: 0 });
			(globals().game as { settings?: { get: () => boolean } }).settings = { get: () => false };

			try {
				callbacks.get('updateActor')?.(actor, hpChange);
				await flushAsync();

				expect(actor.toggleStatusEffect).not.toHaveBeenCalledWith('dying', expect.anything());
			} finally {
				(globals().game as { settings?: unknown }).settings = undefined;
			}
		});

		it.each(['npc', 'minion', 'soloMonster'])('is never set or removed on a %s', async (type) => {
			const callbacks = await registerSync();

			for (const hp of [0, 5]) {
				const actor = createMockCombatActor({ type, hp, hpMax: 20 });
				callbacks.get('updateActor')?.(actor, hpChange);
				await flushAsync();

				expect(actor.toggleStatusEffect).not.toHaveBeenCalledWith('dying', expect.anything());
			}
		});

		it('does not sync a monster on a Wound change', async () => {
			const callbacks = await registerSync();
			const actor = createMockCombatActor({ type: 'npc', hp: 5, hpMax: 20 });

			callbacks.get('updateActor')?.(actor, woundChange);
			await flushAsync();

			expect(actor.toggleStatusEffect).not.toHaveBeenCalled();
		});
	});

	describe('createCombatant hook', () => {
		it('syncs bloodied when combatant is created with bloodied actor', async () => {
			const callbacks = createHookCapture(globals().Hooks.on);
			const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
				.default;
			registerCombatantHealthStateSync();

			const actor = createMockCombatActor({ type: 'npc', hp: 5, hpMax: 10 });

			const createCombatant = callbacks.get('createCombatant');
			expect(createCombatant).toBeDefined();

			const combatant = { actor } as unknown as Combatant.Implementation;
			createCombatant?.(combatant);
			await flushAsync();

			expect(actor.toggleStatusEffect).toHaveBeenCalledWith('bloodied', {
				active: true,
				overlay: false,
			});
		});

		it('does nothing when combatant has no actor', async () => {
			const callbacks = createHookCapture(globals().Hooks.on);
			const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
				.default;
			registerCombatantHealthStateSync();

			const createCombatant = callbacks.get('createCombatant');

			const combatant = { actor: null } as unknown as Combatant.Implementation;
			createCombatant?.(combatant);
			await flushAsync();
		});

		it('only affects the specific combatant actor, not other unlinked tokens', async () => {
			const callbacks = createHookCapture(globals().Hooks.on);
			const registerCombatantHealthStateSync = (await import('../combatantHealthStateSync.js'))
				.default;
			registerCombatantHealthStateSync();

			const newActor = createMockCombatActor({
				id: 'base-goblin',
				type: 'npc',
				hp: 5,
				hpMax: 10,
			});

			const existingActor = createMockCombatActor({
				id: 'base-goblin',
				type: 'npc',
				hp: 10,
				hpMax: 10,
			});

			const createCombatant = callbacks.get('createCombatant');

			const combatant = { actor: newActor } as unknown as Combatant.Implementation;
			createCombatant?.(combatant);
			await flushAsync();

			expect(newActor.toggleStatusEffect).toHaveBeenCalledWith('bloodied', {
				active: true,
				overlay: false,
			});

			expect(existingActor.toggleStatusEffect).not.toHaveBeenCalled();
		});
	});
});
