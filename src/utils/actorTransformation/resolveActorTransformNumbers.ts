import {
	type ActorTransformNumberChoice,
	type ActorTransformNumberChoices,
	type MonsterArmorType,
	SAVE_KEYS,
	SPEED_TYPES,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import type {
	ActorTransformDefenses,
	ActorTransformSaves,
	ActorTransformSpeeds,
	CreatureStats,
} from './creatureStats.js';

/** A hero's armor is a number for Defend; monster armor is a type that lowers damage. */
export type ArmorNumber =
	| { kind: 'hero'; value: number }
	| { kind: 'monster'; type: MonsterArmorType };

/** The numbers of an actor, or of an actor in a Form. The size is a change of the Form. */
export interface ActorNumbers {
	armor: ArmorNumber;
	saves: ActorTransformSaves;
	speeds: ActorTransformSpeeds;
	defenses: ActorTransformDefenses;
}

function pickNumber(own: number, theirs: number, choice: ActorTransformNumberChoice): number {
	if (choice === 'form') return theirs;
	return choice === 'higher' ? Math.max(own, theirs) : own;
}

/**
 * The numbers of an actor in a Form, from its own full numbers. Use higher takes, for each speed and
 * each save, the higher number, and for a save also the better roll. A number that the creature does
 * not give, as a hero's armor, saves and resistances, stays the actor's own.
 */
export function resolveActorTransformNumbers(
	own: ActorNumbers,
	stats: CreatureStats,
	numbers: ActorTransformNumberChoices,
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
				) as ActorTransformSaves)
			: own.saves,
		speeds: Object.fromEntries(
			SPEED_TYPES.map((type) => [
				type,
				pickNumber(own.speeds[type], stats.speeds[type], numbers.speeds),
			]),
		) as ActorTransformSpeeds,
		defenses: numbers.defenses === 'form' && stats.defenses ? stats.defenses : own.defenses,
	};
}
