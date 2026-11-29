import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOLDER_NEXT_TURN_END } from '../holderNextTurnEnd.js';
import { applicationOf, newApplicationLastsLonger } from '../lastsLonger.js';
import type { Moment } from '../momentReached.js';

const context = { roundSeconds: 6, secondsOf: () => 0 };

function makeActor(uuid: string, type = 'npc') {
	return new Actor({ uuid, type, inCombat: true } as never);
}

const goblin = makeActor('Actor.goblin');
const mage = makeActor('Actor.mage', 'character');

function makeCombatant(id: string, actor: object, type = 'npc') {
	return Object.assign(Object.create(Combatant.prototype), { id, actor, type, flags: {} });
}

const mageSeat = makeCombatant('cMage', mage, 'character');
const goblinSeat = makeCombatant('cGoblin', goblin);
const combatants = [mageSeat, goblinSeat];

/** The combat, in this round, on the turn of this combatant. */
function onTurn(round: number, combatant: object) {
	const combat = {
		id: 'combat1',
		started: true,
		round,
		turn: combatants.indexOf(combatant as never),
		combatant,
		combatants: {
			contents: combatants,
			get: (id: string) => combatants.find((each) => each.id === id),
		},
	};
	vi.stubGlobal('game', {
		...game,
		combat,
		combats: new Map([['combat1', combat]]),
		time: { worldTime: 0 },
	});
}

/** An effect on the goblin, applied in round 1 on the turn of this combatant. */
function onGoblin(combatant: { id: string }, lastsUntil: Moment[] = [HOLDER_NEXT_TURN_END]) {
	return Object.assign(Object.create(ActiveEffect.prototype), {
		parent: goblin,
		origin: null,
		system: { lastsUntil },
		start: {
			combat: 'combat1',
			combatant: combatant.id,
			round: 1,
			turn: combatants.indexOf(combatant as never),
			time: 0,
		},
	});
}

const replaces = (old: object, lastsUntil: Moment[] = [HOLDER_NEXT_TURN_END]) =>
	newApplicationLastsLonger({ lastsUntil }, [applicationOf(old as never)], context);

describe('the same effect again, until the end of the next turn', () => {
	beforeEach(() => {
		vi.stubGlobal('fromUuidSync', () => null);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('replaces the old one on the turn that ends it, so it covers the turn after', () => {
		const old = onGoblin(mageSeat);
		onTurn(1, goblinSeat);
		expect(replaces(old)).toBe(true);
	});

	it('keeps the old one before that turn: both end at the same time', () => {
		const old = onGoblin(mageSeat);
		onTurn(1, mageSeat);
		expect(replaces(old)).toBe(false);
	});

	it('keeps the old one on the turn it was applied: both end at the end of the turn after', () => {
		const old = onGoblin(goblinSeat);
		onTurn(1, goblinSeat);
		expect(replaces(old)).toBe(false);
		onTurn(2, goblinSeat);
		expect(replaces(old)).toBe(true);
	});

	it('keeps the old one when the new one also ends with this turn', () => {
		const old = onGoblin(mageSeat);
		onTurn(1, goblinSeat);
		expect(replaces(old, [{ ...HOLDER_NEXT_TURN_END, span: 'currentTurn' }])).toBe(false);
	});

	it('keeps the old one when it waits for more than one turn', () => {
		const second = [{ ...HOLDER_NEXT_TURN_END, value: 2 }];
		const old = onGoblin(mageSeat, second);
		onTurn(1, goblinSeat);
		expect(replaces(old, second)).toBe(false);
	});

	it('keeps the old one outside combat', () => {
		const old = onGoblin(mageSeat);
		vi.stubGlobal('game', { ...game, combat: null, combats: new Map(), time: { worldTime: 0 } });
		expect(replaces(old)).toBe(false);
	});
});
