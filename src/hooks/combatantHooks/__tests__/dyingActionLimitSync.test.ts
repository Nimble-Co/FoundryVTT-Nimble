import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushAsync, getTestGlobals } from '../../../../tests/helpers.js';
import {
	type CombatDefeatSyncTestGlobals,
	createHookCapture,
	createMockCombat,
	createMockCombatant,
} from '../../../../tests/mocks/combat.js';

function globals() {
	return getTestGlobals<CombatDefeatSyncTestGlobals>();
}

function heroActor(id: string, uuid = `Actor.${id}`) {
	return { id, uuid } as unknown as Actor.Implementation;
}

function createDyingEffect(actorId: string) {
	return {
		parent: { documentName: 'Actor', id: actorId, uuid: `Actor.${actorId}` },
		statuses: new Set(['dying']),
	} as unknown as ActiveEffect.Implementation;
}

describe('registerDyingActionLimitSync', () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();

		globals().game.user = { isGM: true };
		globals().game.combats = { contents: [] };
	});

	it('clamps current to 1 and clears carried-over additional actions when an actor becomes Dying', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const register = (await import('../dyingActionLimitSync.js')).default;
		register();

		const combatant = createMockCombatant({
			id: 'c1',
			actorId: 'actor-1',
			actor: heroActor('actor-1'),
			actionsCurrent: 5,
		});
		(
			combatant.system as unknown as { actions: { base: { additional: number } } }
		).actions.base.additional = 2;
		const combat = createMockCombat({
			id: 'combat-1',
			combatants: [combatant],
			turns: [combatant],
			activeCombatant: combatant,
			round: 1,
		});
		globals().game.combats = { contents: [combat] };

		const createActiveEffect = callbacks.get('createActiveEffect');
		createActiveEffect?.(createDyingEffect('actor-1'));
		await flushAsync();

		expect(combat.updateEmbeddedDocuments).toHaveBeenCalledWith('Combatant', [
			{
				_id: 'c1',
				'system.actions.base.current': 1,
				'system.actions.base.additional': 0,
			},
		]);
	});

	it('clears carried-over additional actions even when current is already within the limit', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const register = (await import('../dyingActionLimitSync.js')).default;
		register();

		const combatant = createMockCombatant({
			id: 'c1',
			actorId: 'actor-1',
			actor: heroActor('actor-1'),
			actionsCurrent: 1,
		});
		(
			combatant.system as unknown as { actions: { base: { additional: number } } }
		).actions.base.additional = 2;
		const combat = createMockCombat({
			id: 'combat-1',
			combatants: [combatant],
			turns: [combatant],
			activeCombatant: combatant,
			round: 1,
		});
		globals().game.combats = { contents: [combat] };

		const createActiveEffect = callbacks.get('createActiveEffect');
		createActiveEffect?.(createDyingEffect('actor-1'));
		await flushAsync();

		expect(combat.updateEmbeddedDocuments).toHaveBeenCalledWith('Combatant', [
			{
				_id: 'c1',
				'system.actions.base.current': 1,
				'system.actions.base.additional': 0,
			},
		]);
	});

	it('does not update when the combatant is already within the Dying limit', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const register = (await import('../dyingActionLimitSync.js')).default;
		register();

		const combatant = createMockCombatant({
			id: 'c1',
			actorId: 'actor-1',
			actor: heroActor('actor-1'),
			actionsCurrent: 1,
		});
		const combat = createMockCombat({
			id: 'combat-1',
			combatants: [combatant],
			turns: [combatant],
			activeCombatant: combatant,
			round: 1,
		});
		globals().game.combats = { contents: [combat] };

		const createActiveEffect = callbacks.get('createActiveEffect');
		createActiveEffect?.(createDyingEffect('actor-1'));
		await flushAsync();

		expect(combat.updateEmbeddedDocuments).not.toHaveBeenCalled();
	});

	it('ignores active effects that are not the Dying status', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const register = (await import('../dyingActionLimitSync.js')).default;
		register();

		const combatant = createMockCombatant({
			id: 'c1',
			actorId: 'actor-1',
			actor: heroActor('actor-1'),
			actionsCurrent: 3,
		});
		const combat = createMockCombat({
			id: 'combat-1',
			combatants: [combatant],
			turns: [combatant],
			activeCombatant: combatant,
			round: 1,
		});
		globals().game.combats = { contents: [combat] };

		const createActiveEffect = callbacks.get('createActiveEffect');
		createActiveEffect?.({
			parent: { documentName: 'Actor', id: 'actor-1' },
			statuses: new Set(['bloodied']),
		} as unknown as ActiveEffect.Implementation);
		await flushAsync();

		expect(combat.updateEmbeddedDocuments).not.toHaveBeenCalled();
	});

	it('limits only the unlinked token that became Dying, not others of its base actor', async () => {
		const callbacks = createHookCapture(globals().Hooks.on);
		const register = (await import('../dyingActionLimitSync.js')).default;
		register();

		const uuids = ['Scene.s.Token.a.Actor.guard', 'Scene.s.Token.b.Actor.guard'];
		const combatants = uuids.map((uuid, index) =>
			createMockCombatant({
				id: `c${index}`,
				actorId: 'guard',
				actor: heroActor('guard', uuid),
				actionsCurrent: 3,
			}),
		);
		const combat = createMockCombat({
			id: 'combat-1',
			combatants,
			turns: combatants,
			activeCombatant: combatants[0],
			round: 1,
		});
		globals().game.combats = { contents: [combat] };

		callbacks.get('createActiveEffect')?.({
			parent: { documentName: 'Actor', id: 'guard', uuid: uuids[0] },
			statuses: new Set(['dying']),
		} as unknown as ActiveEffect.Implementation);
		await flushAsync();

		expect(combat.updateEmbeddedDocuments).toHaveBeenCalledTimes(1);
		expect(combat.updateEmbeddedDocuments).toHaveBeenCalledWith('Combatant', [
			expect.objectContaining({ _id: 'c0' }),
		]);
	});

	it('does nothing for non-GM users', async () => {
		globals().game.user = { isGM: false };
		const callbacks = createHookCapture(globals().Hooks.on);
		const register = (await import('../dyingActionLimitSync.js')).default;
		register();

		const combatant = createMockCombatant({
			id: 'c1',
			actorId: 'actor-1',
			actor: heroActor('actor-1'),
			actionsCurrent: 3,
		});
		const combat = createMockCombat({
			id: 'combat-1',
			combatants: [combatant],
			turns: [combatant],
			activeCombatant: combatant,
			round: 1,
		});
		globals().game.combats = { contents: [combat] };

		const createActiveEffect = callbacks.get('createActiveEffect');
		createActiveEffect?.(createDyingEffect('actor-1'));
		await flushAsync();

		expect(combat.updateEmbeddedDocuments).not.toHaveBeenCalled();
	});
});
