import {
	type FormNumberChoice,
	type FormNumberChoices,
	type MonsterArmorType,
	SAVE_KEYS,
	SPEED_TYPES,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import type { CreatureStats, FormDefenses, FormSaves, FormSpeeds } from './creatureStats.js';

/** A hero's armor is a number for Defend; monster armor is a type that lowers damage. */
export type ArmorNumber =
	| { kind: 'hero'; value: number }
	| { kind: 'monster'; type: MonsterArmorType };

/** The numbers of an actor, or of an actor in a Form. The size is a change of the Form. */
export interface ActorNumbers {
	armor: ArmorNumber;
	saves: FormSaves;
	speeds: FormSpeeds;
	defenses: FormDefenses;
}

function pickNumber(own: number, theirs: number, choice: FormNumberChoice): number {
	if (choice === 'form') return theirs;
	return choice === 'higher' ? Math.max(own, theirs) : own;
}

/**
 * The numbers of an actor in a Form, from its own full numbers. Use higher takes, for each speed and
 * each save, the higher number, and for a save also the better roll. A number that the creature does
 * not give, as a hero's armor, saves and resistances, stays the actor's own.
 */
export function resolveFormNumbers(
	own: ActorNumbers,
	stats: CreatureStats,
	numbers: FormNumberChoices,
): ActorNumbers {
	const { saves } = stats;
	return {
		armor:
			numbers.armor === 'form' && stats.armor ? { kind: 'monster', type: stats.armor } : own.armor,
		saves: saves
			? (Object.fromEntries(
					SAVE_KEYS.map((key) => [
						key,
						{
							mod: pickNumber(own.saves[key].mod, saves[key].mod, numbers.saves),
							rollMode: pickNumber(own.saves[key].rollMode, saves[key].rollMode, numbers.saves),
						},
					]),
				) as FormSaves)
			: own.saves,
		speeds: Object.fromEntries(
			SPEED_TYPES.map((type) => [
				type,
				pickNumber(own.speeds[type], stats.speeds[type], numbers.speeds),
			]),
		) as FormSpeeds,
		defenses: numbers.defenses === 'form' && stats.defenses ? stats.defenses : own.defenses,
	};
}
