import type { TransformableActor } from '#types/actorTransformation.d.ts';
import localize from '../localize.js';
import { ACTOR_TRANSFORM, END_ACTOR_TRANSFORMATION } from './actorTransformControls.js';
import { canActorTransformByHand } from './canActorTransformByHand.js';
import { currentActorTransform } from './currentActorTransform.js';
import { endActorTransformation } from './endActorTransformation.js';
import { openActorTransformWindow } from './openActorTransformWindow.js';

export interface ControlledActor extends TransformableActor {
	isOwner: boolean;
	pack?: string | null;
	deleteEmbeddedDocuments(type: 'ActiveEffect', ids: string[]): Promise<unknown>;
}

interface ActorTransformControl {
	label: string;
	/** What it does, when the label does not say all of it. */
	hint?: string;
	icon: string;
	run(): Promise<void>;
}

/** Transform, or End transformation while transformed. Null when this user has neither, or the Form has no End. */
export function actorTransformControl(actor: ControlledActor): ActorTransformControl | null {
	if (!canActorTransformByHand(actor)) return null;
	const form = currentActorTransform(actor);
	if (form && !form.endable) return null;
	if (!form) {
		return {
			label: localize(ACTOR_TRANSFORM.label),
			icon: ACTOR_TRANSFORM.icon,
			run: () => openActorTransformWindow(actor),
		};
	}
	return {
		label: localize(END_ACTOR_TRANSFORMATION.label),
		hint: localize(END_ACTOR_TRANSFORMATION.hint),
		icon: END_ACTOR_TRANSFORMATION.icon,
		run: () => endActorTransformation(actor, { byEndActorTransformation: true }),
	};
}
