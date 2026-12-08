import { beforeEach, describe, expect, it, vi } from 'vitest';
import { systemHookName } from '#system';
import { getTestGlobals } from '../../../tests/helpers.js';
import { createHasPropertyMock, createHookCapture } from '../../../tests/mocks/combat.js';
import type { RuleEvent } from '../ruleEvents.js';

type Hook = (...args: unknown[]) => void;

function globals() {
	return getTestGlobals<{
		game: {
			user: { id: string; isGM: boolean } | null;
			users: { activeGM?: { id: string } | null } | undefined;
		};
		foundry: { utils: { hasProperty: unknown } };
		Hooks: { on: unknown };
	}>();
}

const EVENTS: RuleEvent[] = [
	'killed',
	'dying',
	'zeroHp',
	'healed',
	'wounded',
	'bloodied',
	'woundsGained',
];

interface Fixture {
	hooks: Map<string, Hook>;
	sent: [RuleEvent, unknown][];
}

async function listenToAll(): Promise<Fixture> {
	const hooks = createHookCapture(globals().Hooks.on as never) as Map<string, Hook>;
	const { onRuleEvent } = await import('../ruleEvents.js');
	const sent: [RuleEvent, unknown][] = [];
	for (const event of EVENTS) onRuleEvent(event, (context) => void sent.push([event, context]));
	return { hooks, sent };
}

function creature(hp: number | null, wounds?: { value: number; max: number }) {
	const attributes = {
		...(hp === null ? {} : { hp: { value: hp, max: 20 } }),
		...(wounds ? { wounds } : {}),
	};
	return { type: 'character', system: { attributes } };
}

const hpTo = (hp: number) => ({ system: { attributes: { hp: { value: hp } } } });
const woundsTo = (value: number) => ({ system: { attributes: { wounds: { value } } } });
const hpBefore = (value: number) => ({ nimble: { previousHp: { value, max: 20, temp: 0 } } });
const names = (sent: Fixture['sent']) => sent.map(([event]) => event);

describe('rule events', () => {
	beforeEach(() => {
		vi.resetModules();
		globals().foundry.utils.hasProperty = createHasPropertyMock();
		globals().game.user = { id: 'gm', isGM: true };
		globals().game.users = { activeGM: { id: 'gm' } };
	});

	it('a monster at 0 HP is at 0 HP and killed', async () => {
		const { hooks, sent } = await listenToAll();
		const monster = creature(0);

		hooks.get('updateActor')?.(monster, hpTo(0), hpBefore(6));

		expect(sent).toEqual([
			['zeroHp', { actor: monster, previousHp: 6, currentHp: 0 }],
			['killed', { actor: monster, previousHp: 6, currentHp: 0 }],
		]);
	});

	it('a hero at 0 HP with Wounds left is at 0 HP and dying', async () => {
		const { hooks, sent } = await listenToAll();
		const hero = creature(0, { value: 2, max: 6 });

		hooks.get('updateActor')?.(hero, hpTo(0), {});

		expect(sent).toEqual([
			['zeroHp', { actor: hero, previousHp: 0, currentHp: 0 }],
			['dying', { actor: hero, source: null }],
		]);
	});

	it('the last Wound at 0 HP kills, with no new 0 HP moment', async () => {
		const { hooks, sent } = await listenToAll();
		const hero = creature(0, { value: 6, max: 6 });

		hooks.get('updateActor')?.(hero, woundsTo(6), { nimble: { previousWounds: 5 } });

		expect(names(sent)).toEqual(['woundsGained', 'killed']);
		expect(sent[0][1]).toEqual({ actor: hero, count: 1 });
	});

	it('a Wound while already dying does not start Dying again', async () => {
		const { hooks, sent } = await listenToAll();

		hooks.get('updateActor')?.(creature(0, { value: 3, max: 6 }), woundsTo(3), {});

		expect(sent).toEqual([]);
	});

	it('a creature with no HP is not dead', async () => {
		const { hooks, sent } = await listenToAll();

		hooks.get('updateActor')?.(creature(null), hpTo(0), {});

		expect(names(sent)).toEqual(['zeroHp', 'dying']);
	});

	it('a drop to half HP sends wounded and bloodied', async () => {
		const { hooks, sent } = await listenToAll();

		hooks.get('updateActor')?.(creature(8), hpTo(8), hpBefore(15));

		expect(names(sent)).toEqual(['bloodied', 'wounded']);
	});

	it('a heal that leaves the creature Bloodied sends healed, wounded and bloodied', async () => {
		const { hooks, sent } = await listenToAll();

		hooks.get('updateActor')?.(creature(8), hpTo(8), hpBefore(4));

		expect(names(sent)).toEqual(['bloodied', 'healed', 'wounded']);
	});

	it('a change of max HP alone can make the creature Bloodied', async () => {
		const { hooks, sent } = await listenToAll();

		hooks.get('updateActor')?.(creature(8), { system: { attributes: { hp: { max: 20 } } } }, {});

		expect(names(sent)).toEqual(['bloodied']);
	});

	it('an update with no HP and no Wounds sends nothing', async () => {
		const { hooks, sent } = await listenToAll();

		hooks.get('updateActor')?.(creature(8), { name: 'Renamed' }, {});

		expect(sent).toEqual([]);
	});

	it('the Dying condition starts Dying, with its source', async () => {
		const { hooks, sent } = await listenToAll();
		const hero = creature(5);
		const source = { name: 'Grievous Wound' };

		hooks.get(systemHookName('conditionApplied'))?.({ target: hero, condition: 'dying', source });
		hooks.get(systemHookName('conditionApplied'))?.({ target: hero, condition: 'dazed', source });

		expect(sent).toEqual([['dying', { actor: hero, source }]]);
	});

	it('sends no event on a client that is not the active GM', async () => {
		globals().game.user = { id: 'player', isGM: false };
		const { hooks, sent } = await listenToAll();
		const update = hooks.get('updateActor');

		update?.(creature(0), hpTo(0), {});
		update?.(creature(0, { value: 6, max: 6 }), woundsTo(6), { nimble: { previousWounds: 5 } });
		update?.(creature(0, { value: 2, max: 6 }), hpTo(0), {});
		update?.(creature(8), hpTo(8), hpBefore(4));
		hooks.get(systemHookName('conditionApplied'))?.({ target: creature(5), condition: 'dying' });

		expect(sent).toEqual([]);
	});

	it('sends the same updates on the active GM', async () => {
		const { hooks, sent } = await listenToAll();
		const update = hooks.get('updateActor');

		update?.(creature(0), hpTo(0), {});
		update?.(creature(0, { value: 6, max: 6 }), woundsTo(6), { nimble: { previousWounds: 5 } });
		update?.(creature(0, { value: 2, max: 6 }), hpTo(0), {});
		update?.(creature(8), hpTo(8), hpBefore(4));
		hooks.get(systemHookName('conditionApplied'))?.({ target: creature(5), condition: 'dying' });

		expect(new Set(names(sent))).toEqual(new Set(EVENTS));
	});

	it('a listener that fails does not stop the next one', async () => {
		const hooks = createHookCapture(globals().Hooks.on as never) as Map<string, Hook>;
		const { onRuleEvent } = await import('../ruleEvents.js');
		const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const next = vi.fn();
		onRuleEvent('killed', () => {
			throw new Error('broken rule');
		});
		onRuleEvent('killed', async () => {
			throw new Error('broken async rule');
		});
		onRuleEvent('killed', next);

		hooks.get('updateActor')?.(creature(0), hpTo(0), {});

		expect(next).toHaveBeenCalledTimes(1);
		await vi.waitFor(() => expect(errors).toHaveBeenCalledTimes(2));
		errors.mockRestore();
	});
});

describe('turn, round, encounter end and acting-user events', () => {
	const COMBAT_EVENTS: RuleEvent[] = ['turnStart', 'turnEnd', 'roundChanged', 'encounterEnd'];
	const ACTING_USER_EVENTS: RuleEvent[] = [
		'itemActivated',
		'rest',
		'initiativeRolled',
		'poolGained',
		'chargePoolGained',
		'actorTransformEvent',
	];

	beforeEach(() => {
		vi.resetModules();
		globals().foundry.utils.hasProperty = createHasPropertyMock();
		globals().game.user = { id: 'gm', isGM: true };
		globals().game.users = { activeGM: { id: 'gm' } };
	});

	async function listen(): Promise<Fixture> {
		const hooks = createHookCapture(globals().Hooks.on as never) as Map<string, Hook>;
		const { onRuleEvent } = await import('../ruleEvents.js');
		const sent: [RuleEvent, unknown][] = [];
		for (const event of [...COMBAT_EVENTS, ...ACTING_USER_EVENTS]) {
			onRuleEvent(event, (context) => void sent.push([event, context]));
		}
		return { hooks, sent };
	}

	const actor = { rules: [] };
	const combat = { id: 'combat-1', combatants: { contents: [{ actor }] } };
	const combatant = { actor, combat };

	function fireCombatHooks(hooks: Fixture['hooks']): void {
		hooks.get('nimbleCombatTurnEnd')?.(combatant, { round: 1, turn: 0 });
		hooks.get('nimbleCombatTurnStart')?.(combatant, { round: 2, turn: 0 });
		hooks.get('updateCombat')?.(combat, { round: 2 });
		hooks.get('updateCombat')?.(combat, { started: false });
	}

	function fireActingUserHooks(hooks: Fixture['hooks']): void {
		hooks.get(systemHookName('useItem'))?.({ actor }, null, { targets: [] });
		hooks.get(systemHookName('rest'))?.({ actor, restType: 'safe' });
		hooks.get(systemHookName('initiativeRolled'))?.({ actor, combatant });
		hooks.get(systemHookName('dicePool.changed'))?.({
			actor,
			poolId: 'fury',
			previousFaces: [],
			newFaces: [3],
		});
		hooks.get(systemHookName('chargePool.changed'))?.({
			actor,
			poolId: 'focus',
			previousValue: 0,
			newValue: 1,
		});
		hooks.get(systemHookName('actorTransformEvent'))?.({
			actor,
			events: ['onTransform'],
			rules: [],
			host: null,
		});
	}

	it('a turn start and a turn end carry the combat, combatant, actor and place', async () => {
		const { hooks, sent } = await listen();

		hooks.get('nimbleCombatTurnStart')?.(combatant, { round: 2, turn: 1 });
		hooks.get('nimbleCombatTurnEnd')?.(combatant);

		expect(sent).toEqual([
			['turnStart', { combat, combatant, actor, place: { round: 2, turn: 1 } }],
			['turnEnd', { combat, combatant, actor }],
		]);
	});

	it('a combatant with no actor has no turn events', async () => {
		const { hooks, sent } = await listen();

		hooks.get('nimbleCombatTurnStart')?.({ actor: null, combat });

		expect(sent).toEqual([]);
	});

	it('a round change in either direction sends roundChanged', async () => {
		const { hooks, sent } = await listen();

		hooks.get('updateCombat')?.(combat, { round: 3 });
		hooks.get('updateCombat')?.(combat, { round: 2 });
		hooks.get('updateCombat')?.(combat, { turn: 1 });

		expect(sent).toEqual([
			['roundChanged', { combat, round: 3 }],
			['roundChanged', { combat, round: 2 }],
		]);
	});

	it('a combat that ends and is then deleted ends once', async () => {
		const { hooks, sent } = await listen();

		hooks.get('updateCombat')?.(combat, { started: false });
		hooks.get('deleteCombat')?.(combat);

		expect(sent).toEqual([['encounterEnd', { combat }]]);
	});

	it('a deleted combat that did not end before ends at the delete', async () => {
		const { hooks, sent } = await listen();

		hooks.get('deleteCombat')?.(combat);

		expect(sent).toEqual([['encounterEnd', { combat }]]);
	});

	it('a combat that starts again can end again', async () => {
		const { hooks, sent } = await listen();

		hooks.get('updateCombat')?.(combat, { started: false });
		hooks.get('updateCombat')?.(combat, { started: true });
		hooks.get('updateCombat')?.(combat, { started: false });

		expect(names(sent)).toEqual(['encounterEnd', 'encounterEnd']);
	});

	it('sends no turn, round or encounter end event on the client of a player', async () => {
		globals().game.user = { id: 'player', isGM: false };
		const { hooks, sent } = await listen();

		fireCombatHooks(hooks);
		hooks.get('deleteCombat')?.(combat);

		expect(sent).toEqual([]);
	});

	it('sends the turn, round and encounter end events on the active GM', async () => {
		const { hooks, sent } = await listen();

		fireCombatHooks(hooks);

		expect(names(sent)).toEqual(['turnEnd', 'turnStart', 'roundChanged', 'encounterEnd']);
	});

	it('sends the acting-user events on the client of a player', async () => {
		globals().game.user = { id: 'player', isGM: false };
		const { hooks, sent } = await listen();

		fireActingUserHooks(hooks);

		expect(names(sent)).toEqual(ACTING_USER_EVENTS);
	});

	it('an item use carries its actor, item, targets, card, mana and free use', async () => {
		const { hooks, sent } = await listen();
		const item = { actor };
		const token = { uuid: 'Scene.s.Token.t' };
		const goblin = { rules: [] };
		const free = { of: ['action'], causedBy: ['Item.a:r1'] };

		hooks.get(systemHookName('useItem'))?.(item, null, {
			targets: [{ actor: goblin, document: token }, null],
			manaSpent: 2,
			free,
		});
		hooks.get(systemHookName('unarmedStrike'))?.(actor, null, { targets: [] });

		expect(sent).toEqual([
			[
				'itemActivated',
				{
					sourceItem: item,
					sourceActor: actor,
					targetActors: [goblin],
					targetTokens: [token],
					card: null,
					manaSpent: 2,
					free,
				},
			],
			[
				'itemActivated',
				{ sourceItem: null, sourceActor: actor, targetActors: [], targetTokens: [], card: null },
			],
		]);
	});

	it('a pool change that is not a gain sends nothing', async () => {
		const { hooks, sent } = await listen();

		hooks.get(systemHookName('chargePool.changed'))?.({
			actor,
			poolId: 'focus',
			previousValue: 2,
			newValue: 1,
		});

		expect(sent).toEqual([]);
	});
});
