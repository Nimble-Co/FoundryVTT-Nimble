import localize from '#utils/localize.js';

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
