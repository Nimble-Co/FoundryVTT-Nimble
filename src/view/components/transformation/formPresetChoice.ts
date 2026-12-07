import type { TransformPreset } from '#types/components/TransformDialog.d.ts';
import localize from '#utils/localize.js';
import type { SavedFormPreset } from '#utils/transformation/formPresetStore.js';
import {
	type FormSettings,
	SHIPPED_FORM_PRESETS,
	type ShippedFormPreset,
} from '../../../models/activeEffect/nimbleEffectChoices.js';

const PRESETS = 'NIMBLE.transformation.presets';
const SHIPPED = Object.keys(SHIPPED_FORM_PRESETS) as ShippedFormPreset[];
/** The preset id of settings that agree with no preset. */
const CUSTOM = 'custom';

/** The settings agree with a preset in every value. */
function matches(settings: FormSettings, preset: FormSettings): boolean {
	return (Object.keys(preset) as (keyof FormSettings)[]).every((part) => {
		const own = settings[part] as Record<string, unknown>;
		return Object.entries(preset[part]).every(([key, value]) => own[key] === value);
	});
}

export interface FormPresetChoice {
	/** The id of the preset that the settings agree with, or `custom`. */
	preset: string;
	list: TransformPreset[];
	/** The settings of a preset in the list. */
	settingsOf(id: string): FormSettings | null;
}

/**
 * The shipped and saved presets, and the one the settings agree with: the chosen one while they
 * agree with it, else the first that agrees, else Custom.
 */
export function formPresetChoice(input: {
	settings: FormSettings;
	chosen: string;
	saved: readonly SavedFormPreset[];
	/** Settings that no preset can hold, such as single item ticks. */
	custom?: boolean;
	descriptionOf(id: ShippedFormPreset): string;
	canDelete: boolean;
}): FormPresetChoice {
	const all = [
		...SHIPPED.map((id) => ({ id, settings: SHIPPED_FORM_PRESETS[id] as FormSettings })),
		...input.saved,
	];
	const agrees = input.custom ? [] : all.filter((each) => matches(input.settings, each.settings));
	const preset = (agrees.find(({ id }) => id === input.chosen) ?? agrees[0])?.id ?? CUSTOM;
	const shipped = SHIPPED.map((id) => ({
		id,
		name: localize(`${PRESETS}.${id}.name`),
		description: input.descriptionOf(id),
		checked: preset === id,
		deletable: false,
	}));
	const own = input.saved.map(({ id, name }) => ({
		id,
		name,
		description: localize(`${PRESETS}.saved`),
		checked: preset === id,
		deletable: input.canDelete,
	}));
	const custom = {
		id: CUSTOM,
		name: localize(`${PRESETS}.custom.name`),
		description: localize(`${PRESETS}.custom.description`),
		checked: true,
		deletable: false,
	};
	return {
		preset,
		list: [...shipped, ...own, ...(preset === CUSTOM ? [custom] : [])],
		settingsOf: (id) => all.find((each) => each.id === id)?.settings ?? null,
	};
}
