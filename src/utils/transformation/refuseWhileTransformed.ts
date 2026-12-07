import localize from '../localize.js';
import { currentForm, type FormHolder } from './currentForm.js';

export const END_FIRST = 'NIMBLE.transformation.endFirst';

/** Refuses a level or option change of an actor in a Form, with the reason. Gives true when it refused. */
export function refuseWhileTransformed(actor: FormHolder): boolean {
	if (!currentForm(actor)) return false;
	ui.notifications?.warn(localize(END_FIRST));
	return true;
}
