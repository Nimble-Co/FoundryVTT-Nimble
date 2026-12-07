import { UNARMED_STRIKE } from '#utils/damage/unarmedStrikeId.js';
import { canTransformByHand } from '#utils/transformation/canTransformByHand.js';
import { type CurrentForm, currentForm } from '#utils/transformation/currentForm.js';
import { unusableReason } from '#utils/transformation/unusableReason.js';
import { SPEED_TYPES } from '../../../models/activeEffect/nimbleEffectChoices.js';
import type { FormLike } from './formView.ts';

type SheetActor = Parameters<typeof currentForm>[0] & Parameters<typeof canTransformByHand>[0];
type Speeds = Partial<Record<string, number>>;

/** Each Speed that is the creature's: all of them, or with Use higher each one where it is higher. */
function givenSpeeds({ numbers, stats }: CurrentForm, speeds: Speeds): string[] {
	if (!stats || numbers.speeds === 'keep') return [];
	return SPEED_TYPES.filter(
		(type) =>
			numbers.speeds === 'form' || (stats.speeds[type] > 0 && speeds[type] === stats.speeds[type]),
	);
}

/** The Form that the actor of a sheet is in now. `speeds` are its prepared Speeds. */
export function sheetForm(actor: SheetActor, speeds: Speeds = {}): FormLike | null {
	const form = currentForm(actor);
	return (
		form && {
			id: form.effectId,
			name: form.name,
			canEnd: form.endable && canTransformByHand(actor),
			endable: form.endable,
			givenSpeeds: givenSpeeds(form, speeds),
			unarmedStrikeUnusable: !!unusableReason(actor, UNARMED_STRIKE),
		}
	);
}
