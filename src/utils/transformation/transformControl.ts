import type { TransformWindowCreature } from '#types/components/TransformDialog.d.ts';
import localize from '../localize.js';
import { currentForm } from './currentForm.js';
import { endTransformation } from './endTransformation.js';
import { openTransformWindow } from './openTransformWindow.js';
import { isCreature } from './transformationRefusal.js';

export interface ControlledActor extends TransformWindowCreature {
	isOwner: boolean;
	deleteEmbeddedDocuments(type: 'ActiveEffect', ids: string[]): Promise<unknown>;
}

interface TransformControl {
	label: string;
	/** What it does, when the label does not say all of it. */
	hint?: string;
	icon: string;
	run(): Promise<void>;
}

/** Whether this user can transform the actor by hand: an owner can, with no setting. */
export function canTransformByHand(actor: ControlledActor): boolean {
	return actor.isOwner && isCreature(actor);
}

/** Transform, or End transformation while transformed. Null when this user has neither. */
export function transformControl(actor: ControlledActor): TransformControl | null {
	if (!canTransformByHand(actor)) return null;
	if (!currentForm(actor)) {
		return {
			label: localize('NIMBLE.transformation.transform'),
			icon: 'fa-solid fa-paw',
			run: () => openTransformWindow(actor),
		};
	}
	return {
		label: localize('NIMBLE.transformation.end'),
		hint: localize('NIMBLE.transformation.endHint'),
		icon: 'fa-solid fa-arrow-rotate-left',
		run: () => endTransformation(actor),
	};
}
