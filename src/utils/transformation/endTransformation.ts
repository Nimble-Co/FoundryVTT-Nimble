import type { FreeUseHost } from '#types/cardEvent.d.ts';
import { currentForm } from './currentForm.js';
import { finishEnds, type TransformedActor } from './finishEnds.js';
import { transformations } from './transformationQueue.js';

/**
 * Ends the Form of an actor. Its look goes with the effect, and its tokens get their own size.
 * `host`: the card of the action that ended it.
 */
export function endTransformation(
	actor: TransformedActor,
	options: { byEndTransformation?: boolean; host?: FreeUseHost } = {},
): Promise<void> {
	return transformations.run(actor.uuid, () =>
		finishEnds(actor, currentForm(actor)?.effectId, options),
	);
}

/** Finishes each end that is left, and gives the tokens the size of the Form that is on. */
export function repairTransformation(actor: TransformedActor): Promise<void> {
	return transformations.run(actor.uuid, () => finishEnds(actor));
}
