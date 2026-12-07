import localize from '../localize.js';
import type { TransformationRefusal } from './transformationRefusal.js';

/** Tells this user why `actor` did not transform. */
export function warnRefusal(refusal: TransformationRefusal, { name }: { name: string }): void {
	ui.notifications?.warn(localize(`NIMBLE.transformation.refusals.${refusal}`, { name }));
}
