import { type FormHolder, isOffForm } from './currentForm.js';
import { type FormPart, formIdOf } from './formPart.js';
import { type ActorWithTokens, syncTokenSizes } from './syncTokenSizes.js';

export interface TransformedActor extends FormHolder, ActorWithTokens {
	uuid: string;
	items: Iterable<FormPart>;
	deleteEmbeddedDocuments(type: 'ActiveEffect' | 'Item', ids: string[]): Promise<unknown>;
}

const idsOf = <Part extends FormPart>(documents: Iterable<Part>, accept: (part: Part) => boolean) =>
	[...documents].flatMap((part) => (part.id && accept(part) ? [part.id] : []));

/**
 * Ends the Form with the effect `ending`, each Form whose effect is off, and the parts of each Form
 * whose effect is gone. It reads what goes before the first write. Then it removes the effects, with
 * the Form's own, and the items, and then it gives the tokens their size. It can run again.
 */
export async function finishEnds(actor: TransformedActor, ending?: string | null): Promise<void> {
	const all = [...actor.effects];
	const ended = new Set(idsOf(all, (effect) => effect.id === ending || isOffForm(effect)));
	const staying = new Set(idsOf(all, (effect) => !ended.has(effect.id ?? '')));
	const goes = (part: FormPart) => {
		const form = formIdOf(part);
		return ended.has(part.id ?? '') || (!!form && !staying.has(form));
	};
	const effects = idsOf(all, goes);
	const items = idsOf(actor.items, goes);
	if (effects.length) await actor.deleteEmbeddedDocuments('ActiveEffect', effects);
	if (items.length) await actor.deleteEmbeddedDocuments('Item', items);
	await syncTokenSizes(actor);
}
