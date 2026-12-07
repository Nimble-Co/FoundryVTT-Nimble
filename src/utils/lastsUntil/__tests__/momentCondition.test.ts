import { describe, expect, it } from 'vitest';
import {
	anyMomentReached,
	type LastsUntilCheck,
	type Moment,
	type MomentSubject,
	momentReached,
} from '../momentReached.js';

const COMBAT = 'combat1';
const TINY = { 'self:size': 'tiny' };

function creature(size: string) {
	return { getDomain: () => new Set([`self:size:${size}`, `size:${size}`]) };
}

function moment(fields: Partial<Moment>): Moment {
	return {
		kind: 'event',
		boundary: null,
		clock: null,
		span: null,
		value: null,
		units: null,
		who: 'holder',
		event: 'takeDamage',
		effectName: '',
		...fields,
	};
}

function subject(holder: object): MomentSubject {
	return {
		start: { combat: COMBAT, combatant: 'pip', round: 1, turn: 0, time: 0 },
		startSeat: { combatantId: 'pip', groupId: null, isHero: true },
		holder,
		source: holder,
		held: null,
		origin: null,
		holderInCombat: false,
		isClockTurn: (clock, seat) => clock === 'holder' && seat.combatantId === 'pip',
		relatesTo: (combatId) => combatId === COMBAT,
		secondsOf: (units, n) => n * ({ rounds: 6, minutes: 60, hours: 3600, days: 86400 }[units] ?? 0),
	};
}

const damaged = (actor: object): LastsUntilCheck => ({ type: 'event', event: 'takeDamage', actor });

describe('a Lasts Until line with a condition', () => {
	it('ends the effect when its event happens and the creature that has it is Tiny', () => {
		const pip = creature('tiny');
		expect(momentReached(moment({ predicate: TINY }), subject(pip), damaged(pip))).toBe(true);
	});

	it('does not end the effect on a Medium creature after the same damage', () => {
		const ogre = creature('medium');
		expect(momentReached(moment({ predicate: TINY }), subject(ogre), damaged(ogre))).toBe(false);
	});

	it('reads the creature that has the effect, not the source', () => {
		const pip = creature('medium');
		const caster = creature('tiny');
		const reached = momentReached(
			moment({ predicate: TINY }),
			{ ...subject(pip), source: caster },
			damaged(pip),
		);
		expect(reached).toBe(false);
	});

	it('does not end the effect when the condition is true but the event does not happen', () => {
		const pip = creature('tiny');
		const check: LastsUntilCheck = { type: 'event', event: 'attack', actor: pip };
		expect(momentReached(moment({ predicate: TINY }), subject(pip), check)).toBe(false);
	});

	it('works for a turn line', () => {
		const line = moment({
			kind: 'turn',
			boundary: 'end',
			clock: 'holder',
			span: 'currentTurn',
			event: null,
			who: null,
			predicate: TINY,
		});
		const check: LastsUntilCheck = {
			type: 'turnEnd',
			combatId: COMBAT,
			seat: { combatantId: 'pip', groupId: null, isHero: true },
			round: 1,
		};
		expect(momentReached(line, subject(creature('tiny')), check)).toBe(true);
		expect(momentReached(line, subject(creature('small')), check)).toBe(false);
	});

	it('works for a round line', () => {
		const line = moment({
			kind: 'turn',
			boundary: 'end',
			span: 'currentRound',
			event: null,
			who: null,
			predicate: TINY,
		});
		const check: LastsUntilCheck = { type: 'roundEnd', combatId: COMBAT, round: 1 };
		expect(momentReached(line, subject(creature('tiny')), check)).toBe(true);
		expect(momentReached(line, subject(creature('small')), check)).toBe(false);
	});

	it('works for a time line', () => {
		const line = moment({
			kind: 'time',
			value: 1,
			units: 'minutes',
			event: null,
			who: null,
			predicate: TINY,
		});
		const check: LastsUntilCheck = { type: 'worldTime', worldTime: 60 };
		expect(momentReached(line, subject(creature('tiny')), check)).toBe(true);
		expect(momentReached(line, subject(creature('small')), check)).toBe(false);
	});

	it('works for a rest line', () => {
		const pip = creature('tiny');
		const ogre = creature('medium');
		const line = moment({ event: 'rest', predicate: TINY });
		const rest = (actor: object): LastsUntilCheck => ({ type: 'event', event: 'rest', actor });
		expect(momentReached(line, subject(pip), rest(pip))).toBe(true);
		expect(momentReached(line, subject(ogre), rest(ogre))).toBe(false);
	});

	it('works for another effect that ends', () => {
		const pip = creature('tiny');
		const ogre = creature('medium');
		const line = moment({ event: 'effectEnds', who: null, effectName: 'Rage', predicate: TINY });
		const ends = (actor: object): LastsUntilCheck => ({
			type: 'event',
			event: 'effectEnds',
			actor,
			effectName: 'Rage',
		});
		expect(momentReached(line, subject(pip), ends(pip))).toBe(true);
		expect(momentReached(line, subject(ogre), ends(ogre))).toBe(false);
	});

	it('works for a combat end line', () => {
		const line = moment({ event: 'combatEnd', who: null, predicate: TINY });
		const check: LastsUntilCheck = { type: 'combatEnd', combatId: COMBAT, started: true };
		expect(momentReached(line, subject(creature('tiny')), check)).toBe(true);
		expect(momentReached(line, subject(creature('small')), check)).toBe(false);
	});

	it('lets a line in every case end the effect when a line with a condition does not', () => {
		const ogre = creature('medium');
		const lines = [moment({ predicate: TINY }), moment({})];
		expect(anyMomentReached(lines, subject(ogre), damaged(ogre))).toBe(true);
	});
});

describe('a Lasts Until line with no condition', () => {
	it('ends the effect in every case, with no condition data', () => {
		const ogre = creature('medium');
		expect(momentReached(moment({}), subject(ogre), damaged(ogre))).toBe(true);
	});

	it('ends the effect in every case, with empty conditions', () => {
		const ogre = creature('medium');
		expect(momentReached(moment({ predicate: {} }), subject(ogre), damaged(ogre))).toBe(true);
	});
});
