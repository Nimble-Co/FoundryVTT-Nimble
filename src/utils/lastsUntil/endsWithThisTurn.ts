import { effectSubject, seatOf } from '#utils/lastsUntil/effectSubject.js';
import {
	type LastsUntilCheck,
	type Moment,
	momentCount,
	momentReached,
} from '#utils/lastsUntil/momentReached.js';

interface TimedEffect {
	system?: { lastsUntil?: Moment[] };
	start?: { combat?: string | { id?: string | null } | null } | null;
}

function combatOf(effect: TimedEffect): Combat | null {
	const applied = effect.start?.combat;
	const id = typeof applied === 'string' ? applied : applied?.id;
	return ((id ? game.combats?.get(id) : null) ?? game.combat ?? null) as Combat | null;
}

/**
 * Whether an effect on a creature ends when the turn in progress ends. A moment that counts more
 * than one turn is left out, as the estimate does not read the turns it has counted.
 */
export function endsWithThisTurn(effect: TimedEffect): boolean {
	const moments = (effect.system?.lastsUntil ?? []).map((moment, index) => ({ moment, index }));
	const ending = moments.filter(
		({ moment }) => moment.kind === 'turn' && moment.boundary === 'end' && momentCount(moment) < 2,
	);
	if (ending.length < 1) return false;

	const combat = combatOf(effect);
	const combatant = combat?.combatant;
	if (!combat?.started || !combat.id || !combatant) return false;
	const check: LastsUntilCheck = {
		type: 'turnEnd',
		combatId: combat.id,
		seat: seatOf(combatant as Combatant.Implementation),
		round: combat.round,
		turn: combat.turn,
	};
	const subject = effectSubject(effect as unknown as ActiveEffect, check, combat);
	return ending.some(({ moment, index }) => momentReached(moment, subject, check, index));
}
