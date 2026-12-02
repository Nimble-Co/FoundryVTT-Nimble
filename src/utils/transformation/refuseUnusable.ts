import { UNARMED_STRIKE } from '../damage/unarmedStrikeId.js';
import localize from '../localize.js';
import type { FormHolder } from './currentForm.js';
import { type UsableItem, unusableReason } from './unusableReason.js';

/** An item, Unarmed Strike, or nothing (an empty choice), as a use reads it. */
export type UsedThing = (UsableItem & { name?: string | null }) | typeof UNARMED_STRIKE | null;

const nameOf = (thing: Exclude<UsedThing, null>) =>
	thing === UNARMED_STRIKE ? localize('NIMBLE.ui.heroicActions.unarmedStrike') : (thing.name ?? '');

/** True, with a warning that gives the reason, when the actor cannot use one of these things now. */
export function refuseUnusable(
	actor: FormHolder | null | undefined,
	...things: UsedThing[]
): boolean {
	if (!actor) return false;
	for (const thing of things) {
		if (!thing) continue;
		const reason = unusableReason(actor, thing);
		if (!reason) continue;
		ui.notifications?.warn(
			localize('NIMBLE.transformation.unusable.refused', {
				name: nameOf(thing),
				reason: localize(reason),
			}),
		);
		return true;
	}
	return false;
}
