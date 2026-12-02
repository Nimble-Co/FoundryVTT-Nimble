import { SYSTEM_ID } from '#system';
import localize from '#utils/localize.js';
import {
	type FormSettings,
	SHIPPED_FORM_PRESETS,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import { FORM_PRESETS_SETTING_KEY } from '../../settings/formPresetSettings.js';

export interface SavedFormPreset {
	id: string;
	name: string;
	settings: FormSettings;
}

const BASE = SHIPPED_FORM_PRESETS.lookOnly;

const sameName = (left: string, right: string) =>
	left.trim().toLocaleLowerCase() === right.trim().toLocaleLowerCase();

/** A stored preset with each part that it does not hold, as from an older version, filled in. */
function complete(stored: Partial<SavedFormPreset>): SavedFormPreset {
	const settings = (stored.settings ?? {}) as Partial<FormSettings>;
	return {
		id: String(stored.id ?? ''),
		name: String(stored.name ?? ''),
		settings: {
			look: { ...BASE.look, ...settings.look },
			numbers: { ...BASE.numbers, ...settings.numbers },
			hp: { ...BASE.hp, ...settings.hp },
			keepAtEnd: { ...BASE.keepAtEnd, ...settings.keepAtEnd },
			keep: { ...BASE.keep, ...settings.keep },
			abilities: { ...BASE.abilities, ...settings.abilities },
		},
	};
}

function stored(): SavedFormPreset[] {
	const value = game.settings?.get(SYSTEM_ID as 'core', FORM_PRESETS_SETTING_KEY as 'rollMode');
	return Array.isArray(value) ? (value as Partial<SavedFormPreset>[]).map(complete) : [];
}

async function write(presets: SavedFormPreset[]): Promise<void> {
	await game.settings.set(
		SYSTEM_ID as 'core',
		FORM_PRESETS_SETTING_KEY as 'rollMode',
		presets as never,
	);
}

/** The presets that a GM saved for the world. A Form holds its own copy of the settings, so a change here does not change a Form that is on. */
export const formPresetStore = {
	list: stored,
	named: (name: string) => stored().find((preset) => sameName(preset.name, name)) ?? null,
	/** The name of a preset that comes with the system, which no saved preset can have. */
	isShippedName: (name: string) =>
		Object.keys(SHIPPED_FORM_PRESETS).some((id) =>
			sameName(localize(`NIMBLE.transformation.presets.${id}.name`), name),
		),
	/** A preset with the name of a saved one replaces it. */
	async save(name: string, settings: FormSettings): Promise<void> {
		const presets = stored();
		const index = presets.findIndex((preset) => sameName(preset.name, name));
		const preset = {
			id: index < 0 ? foundry.utils.randomID() : (presets[index]?.id ?? ''),
			name: name.trim(),
			settings: structuredClone(settings),
		};
		if (index < 0) presets.push(preset);
		else presets[index] = preset;
		await write(presets);
	},
	async remove(id: string): Promise<void> {
		await write(stored().filter((preset) => preset.id !== id));
	},
};
