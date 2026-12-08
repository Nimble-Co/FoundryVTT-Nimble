import { UNARMED_STRIKE } from '../damage/unarmedStrikeId.js';
import localize from '../localize.js';
import type { ActorTransformHolder } from './currentActorTransform.js';
import { type UsableItem, unusableReason } from './unusableReason.js';

/** An item that a use uses, Unarmed Strike, or nothing (an empty choice). The warning names it. */
export type UsedItemOrStrike =
	| (UsableItem & { name?: string | null })
	| typeof UNARMED_STRIKE
	| null;

const nameOf = (used: Exclude<UsedItemOrStrike, null>) =>
	used === UNARMED_STRIKE ? localize('NIMBLE.ui.heroicActions.unarmedStrike') : (used.name ?? '');

/**
 * True, with a warning that gives the reason, when one of these cannot be used now. An item reads its
 * prepared field; Unarmed Strike reads the actor.
 */
export function refuseUnusable(
	actor: ActorTransformHolder | null | undefined,
	...used: UsedItemOrStrike[]
): boolean {
	for (const each of used) {
		if (!each) continue;
		const reason = unusableReason(actor ?? {}, each);
		if (!reason) continue;
		ui.notifications?.warn(
			localize('NIMBLE.transformation.unusable.refused', {
				name: nameOf(each),
				reason: localize(reason),
			}),
		);
		return true;
	}
	return false;
}

/** The item at this uuid, such as the feature of a line or a row on an older card, for `refuseUnusable`. */
export function usedItemAt(itemUuid: string | null | undefined): UsedItemOrStrike {
	return itemUuid ? ((fromUuidSync(itemUuid as never) as UsedItemOrStrike) ?? null) : null;
}
