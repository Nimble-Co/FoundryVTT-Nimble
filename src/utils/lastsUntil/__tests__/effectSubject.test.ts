import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { combatActor, combatOf, seatedCombatant } from '../../../../tests/fixtures/lastsUntil.js';
import { effectSubject, seatOf } from '../effectSubject.js';
import type { LastsUntilCheck } from '../momentReached.js';

const COMBAT = 'combat1';

const goblin = combatActor('Actor.goblin');
const tessa = combatActor('Actor.tessa', 'character');
const bystander = combatActor('Actor.bystander');
const goblinCombatant = seatedCombatant('cGoblin', goblin);
const tessaCombatant = seatedCombatant('cTessa', tessa, 'character');
const bystanderCombatant = seatedCombatant('cBystander', bystander);
const combatants = [tessaCombatant, goblinCombatant, bystanderCombatant];

const combat = combatOf(COMBAT, combatants);

const spell = new Item({ uuid: 'Actor.tessa.Item.sand', actor: tessa } as never);

function makeEffect() {
	return Object.assign(Object.create(ActiveEffect.prototype), {
		parent: goblin,
		origin: spell.uuid,
		start: { combat: COMBAT, combatant: 'cTessa', round: 1, turn: 0, time: 0 },
	}) as ActiveEffect;
}

const turnEnd: LastsUntilCheck = {
	type: 'turnEnd',
	combatId: COMBAT,
	seat: seatOf(tessaCombatant),
	round: 1,
};

beforeEach(() => {
	vi.stubGlobal(
		'fromUuidSync',
		vi.fn((uuid: string) => {
			if (uuid === spell.uuid) return spell;
			if (uuid === bystander.uuid) return bystander;
			return null;
		}),
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('effectSubject isClockTurn', () => {
	it.each([
		['the holder', goblinCombatant],
		['the source', tessaCombatant],
		['a creature that is neither', bystanderCombatant],
	])('counts the turn of %s for the any clock', (_who, combatant) => {
		const subject = effectSubject(makeEffect(), turnEnd, combat);

		expect(subject.isClockTurn('any', seatOf(combatant))).toBe(true);
	});

	it('counts only the holder turn for the holder clock', () => {
		const subject = effectSubject(makeEffect(), turnEnd, combat);

		expect(subject.isClockTurn('holder', seatOf(goblinCombatant))).toBe(true);
		expect(subject.isClockTurn('holder', seatOf(bystanderCombatant))).toBe(false);
	});
});

describe('effectSubject held', () => {
	it('reads the creature the effect is tied to from its flag', () => {
		const effect = Object.assign(makeEffect(), {
			flags: { [SYSTEM_ID]: { heldActorUuid: bystander.uuid } },
		});

		expect(effectSubject(effect, turnEnd, combat).held).toBe(bystander);
	});

	it('has no held creature when the effect names none', () => {
		expect(effectSubject(makeEffect(), turnEnd, combat).held).toBeNull();
	});
});
