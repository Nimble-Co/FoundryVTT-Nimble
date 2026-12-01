import { currentForm, type FormHolder } from './currentForm.js';

interface TransformedActor extends FormHolder {
	deleteEmbeddedDocuments(type: 'ActiveEffect', ids: string[]): Promise<unknown>;
}

/** Ends the Form of an actor. Its look is on the effect, so it goes with the effect. */
export async function endTransformation(actor: TransformedActor): Promise<void> {
	const form = currentForm(actor);
	if (form) await actor.deleteEmbeddedDocuments('ActiveEffect', [form.effectId]);
}
