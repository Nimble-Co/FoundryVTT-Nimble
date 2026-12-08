import localize from '../localize.js';
import { type ActorTransformHolder, currentActorTransform } from './currentActorTransform.js';

export const END_FIRST = 'NIMBLE.transformation.endFirst';

/** Refuses a level or option change of an actor in a Form, with the reason. Gives true when it refused. */
export function refuseWhileActorTransformed(actor: ActorTransformHolder): boolean {
	if (!currentActorTransform(actor)) return false;
	ui.notifications?.warn(localize(END_FIRST));
	return true;
}
