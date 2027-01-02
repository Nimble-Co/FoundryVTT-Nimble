import type { EffectChoice } from '#types/components/ItemActivationConfigDialog.d.ts';

export interface EffectChoiceFieldProps {
	choices: readonly EffectChoice[];
	/** The id of the picked effect, null while the player has picked none. */
	picked: string | null;
}
