import { beforeFormOf } from './beforeForm.js';
import { type FormHolder, isOffForm } from './currentForm.js';
import { type FormPart, formIdOf } from './formPart.js';
import { type GivingBackActor, giveBackBeforeForm } from './giveBackBeforeForm.js';
import { type ActorWithTokens, syncTokenSizes } from './syncTokenSizes.js';

export interface TransformedActor extends FormHolder, ActorWithTokens, GivingBackActor {
	uuid: string;
	flags?: object | null;
	items: Iterable<FormPart>;
	deleteEmbeddedDocuments(type: 'ActiveEffect' | 'Item', ids: string[]): Promise<unknown>;
}

const idsOf = <Part extends FormPart>(documents: Iterable<Part>, accept: (part: Part) => boolean) =>
	[...documents].flatMap((part) => (part.id && accept(part) ? [part.id] : []));

/**
 * Ends the Form with the effect `endingId`, each Form whose effect is off, and the parts of each Form
 * whose effect is gone. It reads what goes before the first write. It removes the effects first, with
 * the Form's own, then the items, then it gives back the values from before the Form, then it gives
 * the tokens their size. It can run again.
 */
export async function finishEnds(actor: TransformedActor, endingId?: string | null): Promise<void> {
	const effects = [...actor.effects];
	const ended = new Set(idsOf(effects, (effect) => effect.id === endingId || isOffForm(effect)));
	const staying = new Set(idsOf(effects, (effect) => !ended.has(effect.id ?? '')));
	const isGoing = (part: FormPart) => {
		const formId = formIdOf(part);
		return ended.has(part.id ?? '') || (!!formId && !staying.has(formId));
	};
	const effectIds = idsOf(effects, isGoing);
	const itemIds = idsOf(actor.items, isGoing);
	const before = beforeFormOf(actor);
	if (effectIds.length) await actor.deleteEmbeddedDocuments('ActiveEffect', effectIds);
	if (itemIds.length) await actor.deleteEmbeddedDocuments('Item', itemIds);
	if (before && !staying.has(before.formId)) await giveBackBeforeForm(actor, before);
	await syncTokenSizes(actor);
}
