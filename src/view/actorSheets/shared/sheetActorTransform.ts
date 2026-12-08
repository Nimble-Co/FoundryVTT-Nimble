import { canActorTransformByHand } from '#utils/actorTransformation/canActorTransformByHand.js';
import {
	type CurrentActorTransform,
	currentActorTransform,
} from '#utils/actorTransformation/currentActorTransform.js';
import { unusableReason } from '#utils/actorTransformation/unusableReason.js';
import { UNARMED_STRIKE } from '#utils/damage/unarmedStrikeId.js';
import { SPEED_TYPES } from '../../../models/activeEffect/nimbleEffectChoices.js';
import type { ActorTransformLike } from './actorTransformView.ts';

type SheetActor = Parameters<typeof currentActorTransform>[0] &
	Parameters<typeof canActorTransformByHand>[0];
type Speeds = Partial<Record<string, number>>;

/** Each Speed that is the creature's: all of them, or with Use higher each one where it is higher. */
function givenSpeeds({ numbers, stats }: CurrentActorTransform, speeds: Speeds): string[] {
	if (!stats || numbers.speeds === 'keep') return [];
	return SPEED_TYPES.filter(
		(type) =>
			numbers.speeds === 'form' || (stats.speeds[type] > 0 && speeds[type] === stats.speeds[type]),
	);
}

/** The Form that the actor of a sheet is in now. `speeds` are its prepared Speeds. */
export function sheetActorTransform(
	actor: SheetActor,
	speeds: Speeds = {},
): ActorTransformLike | null {
	const form = currentActorTransform(actor);
	return (
		form && {
			id: form.effectId,
			name: form.name,
			canEnd: form.endable && canActorTransformByHand(actor),
			endable: form.endable,
			givenSpeeds: givenSpeeds(form, speeds),
			unarmedStrikeUnusable: !!unusableReason(actor, UNARMED_STRIKE),
		}
	);
}
