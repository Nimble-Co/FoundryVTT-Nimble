import { SYSTEM_ID } from '#system';

/** The presets of the Transform window that a GM saved for the world. */
export const ACTOR_TRANSFORM_PRESETS_SETTING_KEY = 'formPresets';

/** Every user reads the presets. Only a GM writes them. */
export function registerActorTransformPresetSetting(): void {
	game.settings.register(
		SYSTEM_ID as 'core',
		ACTOR_TRANSFORM_PRESETS_SETTING_KEY as 'rollMode',
		{
			scope: 'world',
			config: false,
			type: Array,
			default: [],
		} as unknown as Parameters<typeof game.settings.register>[2],
	);
}
