import { currentForm, type FormHolder } from './currentForm.js';
import { type ActorWithTokens, syncTokenSizes } from './syncTokenSizes.js';

interface TransformedActor extends FormHolder, ActorWithTokens {
	deleteEmbeddedDocuments(type: 'ActiveEffect', ids: string[]): Promise<unknown>;
}

/** Ends the Form of an actor. Its look goes with the effect, and its tokens get their own size. */
export async function endTransformation(actor: TransformedActor): Promise<void> {
	const form = currentForm(actor);
	if (!form) return;
	await actor.deleteEmbeddedDocuments('ActiveEffect', [form.effectId]);
	await syncTokenSizes(actor);
}
