import { SYSTEM_ID } from '#system';
import { currentForm, type FormHolder } from './currentForm.js';
import { FORM_PART_FLAG } from './formPart.js';
import { type UsableItem, unusableReason } from './unusableReason.js';

interface EffectSource {
	transfer?: boolean;
	flags?: Record<string, Record<string, unknown> | undefined> | null;
}

interface ChosenFeature extends UsableItem {
	uuid: string;
	toObject(): { effects?: EffectSource[] | null };
}

interface FeatureHolder extends FormHolder {
	items: Iterable<unknown>;
}

/**
 * The effects that the chosen features of `actor` give in its current Form, as parts of that Form: each
 * effect of a feature that is not always on, once. A feature that is gone or Unusable gives none.
 */
export function chosenFeatureEffects(actor: FeatureHolder, uuids: readonly string[]): object[] {
	const formId = currentForm(actor)?.effectId;
	if (!formId) return [];
	const chosen = new Set(uuids);
	return [...actor.items]
		.filter((item): item is ChosenFeature => chosen.has((item as ChosenFeature).uuid))
		.filter((feature) => !unusableReason(actor, feature))
		.flatMap((feature) =>
			(feature.toObject().effects ?? [])
				.filter((effect) => !effect.transfer)
				.map((effect) => ({
					...effect,
					_id: foundry.utils.randomID(),
					origin: feature.uuid,
					flags: {
						...effect.flags,
						[SYSTEM_ID]: { ...effect.flags?.[SYSTEM_ID], [FORM_PART_FLAG]: formId },
					},
				})),
		);
}
