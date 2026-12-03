import type { TransformableActor } from '#types/transformation.d.ts';
import localize from '../localize.js';
import { canTransformByHand } from './canTransformByHand.js';
import { currentForm } from './currentForm.js';
import { endTransformation } from './endTransformation.js';
import { openTransformWindow } from './openTransformWindow.js';
import { END_TRANSFORMATION, TRANSFORM } from './transformControls.js';

export interface ControlledActor extends TransformableActor {
	isOwner: boolean;
	pack?: string | null;
	deleteEmbeddedDocuments(type: 'ActiveEffect', ids: string[]): Promise<unknown>;
}

interface TransformControl {
	label: string;
	/** What it does, when the label does not say all of it. */
	hint?: string;
	icon: string;
	run(): Promise<void>;
}

/** Transform, or End transformation while transformed. Null when this user has neither, or the Form has no End. */
export function transformControl(actor: ControlledActor): TransformControl | null {
	if (!canTransformByHand(actor)) return null;
	const form = currentForm(actor);
	if (form && !form.endable) return null;
	if (!form) {
		return {
			label: localize(TRANSFORM.label),
			icon: TRANSFORM.icon,
			run: () => openTransformWindow(actor),
		};
	}
	return {
		label: localize(END_TRANSFORMATION.label),
		hint: localize(END_TRANSFORMATION.hint),
		icon: END_TRANSFORMATION.icon,
		run: () => endTransformation(actor, { byEndTransformation: true }),
	};
}
