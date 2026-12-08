import { currentForm } from './currentForm.js';
import { type FormEndOptions, finishEnds, type TransformedActor } from './finishEnds.js';
import { transformations } from './transformationQueue.js';

/**
 * Ends the Form of an actor. Its look goes with the effect, and its tokens get their own size.
 * `host`: the card of the action that ended it.
 */
export function endTransformation(
	actor: TransformedActor,
	options: FormEndOptions = {},
): Promise<void> {
	return transformations.run(actor.uuid, async () => {
		await finishEnds(actor, currentForm(actor)?.effectId, options);
	});
}

/** Finishes each end that is left, and gives the tokens the size of the Form that is on. */
export function repairTransformation(actor: TransformedActor): Promise<void> {
	return transformations.run(actor.uuid, async () => {
		await finishEnds(actor);
	});
}

/**
 * Takes back the Form with this effect, as when its start fails: no Form events, and the values
 * from before it come back. For a Form a use started when that use is taken back.
 */
export function takeBackTransformation(actor: TransformedActor, effectId: string): Promise<void> {
	return transformations.run(actor.uuid, async () => {
		await finishEnds(actor, effectId, { sendEvents: false });
	});
}
