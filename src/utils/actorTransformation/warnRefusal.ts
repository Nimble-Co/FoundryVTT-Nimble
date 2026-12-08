import localize from '../localize.js';
import type { ActorTransformationRefusal } from './actorTransformationRefusal.js';

/** Tells this user why `actor` did not transform. */
export function warnRefusal(refusal: ActorTransformationRefusal, { name }: { name: string }): void {
	ui.notifications?.warn(localize(`NIMBLE.transformation.refusals.${refusal}`, { name }));
}
