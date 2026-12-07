import localize from '#utils/localize.js';
import { SPEED_TYPES } from '../../models/activeEffect/nimbleEffectChoices.js';
import { type CreatureSystem, creatureStats } from './creatureStats.js';

/** The parts of an actor that give its level. */
export interface LeveledActor {
	levels?: { character?: number };
	system: { details?: { level?: unknown } };
}

/** "Level 5, Medium" or "Level 1/4, Tiny" */
export function creatureInfo({ levels, system }: LeveledActor, size: string): string {
	return localize('NIMBLE.transformation.info', {
		level: String(levels?.character ?? system.details?.level ?? ''),
		size: localize(`NIMBLE.sizeCategories.${size}`),
	});
}

/** "Level 1/4, Tiny, HP 8, Fly 10": a row of a creature list. A hero has no HP of its own here. */
export function creatureRowInfo(
	actor: LeveledActor & { system: CreatureSystem },
	size: string,
): string {
	const { hp, speeds } = creatureStats(actor.system);
	const numbers = SPEED_TYPES.filter((type) => type !== 'walk' && speeds[type] > 0).map((type) =>
		localize('NIMBLE.transformation.numbers.speed', {
			speed: localize(`NIMBLE.transformation.numbers.speedNames.${type}`),
			value: String(speeds[type]),
		}),
	);
	if (hp !== null) numbers.unshift(localize('NIMBLE.transformation.rowHp', { hp: String(hp) }));
	return [creatureInfo(actor, size), ...numbers].join(', ');
}
