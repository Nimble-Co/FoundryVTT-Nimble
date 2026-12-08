import { transformations } from './actorTransformationQueue.js';
import { currentActorTransform } from './currentActorTransform.js';
import { type ActorTransformEndOptions, finishEnds, type TransformedActor } from './finishEnds.js';

/**
 * Ends the Form of an actor. Its look goes with the effect, and its tokens get their own size.
 * `host`: the card of the action that ended it.
 */
export function endActorTransformation(
	actor: TransformedActor,
	options: ActorTransformEndOptions = {},
): Promise<void> {
	return transformations.run(actor.uuid, async () => {
		await finishEnds(actor, currentActorTransform(actor)?.effectId, options);
	});
}

/** Finishes each end that is left, and gives the tokens the size of the Form that is on. */
export function repairActorTransformation(actor: TransformedActor): Promise<void> {
	return transformations.run(actor.uuid, async () => {
		await finishEnds(actor);
	});
}

/**
 * Takes back the Form with this effect, as when its start fails: no Form events, and the values
 * from before it come back. For a Form a use started when that use is taken back.
 */
export function takeBackActorTransformation(
	actor: TransformedActor,
	effectId: string,
): Promise<void> {
	return transformations.run(actor.uuid, async () => {
		await finishEnds(actor, effectId, { sendEvents: false });
	});
}
