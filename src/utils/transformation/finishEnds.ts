import { TEMP_HP_KEPT_OPTION } from '../actor/effectTempHp.js';
import { beforeFormOf } from './beforeForm.js';
import { type FormEffect, type FormHolder, isOffForm } from './currentForm.js';
import { type FormPart, formIdOf } from './formPart.js';
import { type GivingBackActor, giveBackBeforeForm } from './giveBackBeforeForm.js';
import { type ActorWithTokens, type SceneToken, syncTokenSizes } from './syncTokenSizes.js';
import { syncUnlinkedValues, type ValueToken } from './syncUnlinkedValues.js';

export interface TransformedActor extends FormHolder, ActorWithTokens, GivingBackActor {
	effects: Iterable<FormEffect>;
	uuid: string;
	flags?: object | null;
	/** The actor of an unlinked token, whose own data is in the delta of its token. */
	isToken?: boolean;
	items: Iterable<FormPart>;
	deleteEmbeddedDocuments(
		type: 'ActiveEffect' | 'Item',
		ids: string[],
		options?: object,
	): Promise<unknown>;
	getDependentTokens(options: { concreteOnly: true }): (SceneToken & ValueToken)[];
}

type TokenOfActor = { token?: { delta?: { _source: { flags?: object | null } } | null } | null };

/** The data that the actor holds itself: for the actor of an unlinked token, its token's delta. */
const ownData = (actor: TransformedActor) =>
	actor.isToken ? ((actor as TokenOfActor).token?.delta?._source ?? {}) : actor;

const idsOf = <Part extends FormPart>(documents: Iterable<Part>, accept: (part: Part) => boolean) =>
	[...documents].flatMap((part) => (part.id && accept(part) ? [part.id] : []));

/**
 * Ends the Form with the effect `endingId`, each Form whose effect is off, and the parts of each Form
 * whose effect is gone. It reads what goes before the first write. It removes the effects first, with
 * the Form's own, then the items, then it gives back the values from before the Form, then it gives
 * the tokens their size. It can run again. On a change of form, the next start sets the token size.
 * With `keepTempHp`, the linked temp HP stay and the temp HP from before the Form do not go back.
 */
export async function finishEnds(
	actor: TransformedActor,
	endingId?: string | null,
	{ change = false, keepTempHp = false } = {},
): Promise<void> {
	const effects = [...actor.effects];
	const ended = new Set(idsOf(effects, (effect) => effect.id === endingId || isOffForm(effect)));
	const staying = new Set(idsOf(effects, (effect) => !ended.has(effect.id ?? '')));
	const isGoing = (part: FormPart) => {
		const formId = formIdOf(part);
		return ended.has(part.id ?? '') || (!!formId && !staying.has(formId));
	};
	const effectIds = idsOf(effects, isGoing);
	const itemIds = idsOf(actor.items, isGoing);
	// The actor of a token also shows the record of its base actor, which it does not hold.
	const before = beforeFormOf(ownData(actor));
	const shown = actor.isToken ? beforeFormOf(actor) : null;
	if (effectIds.length && keepTempHp) {
		await actor.deleteEmbeddedDocuments('ActiveEffect', effectIds, { [TEMP_HP_KEPT_OPTION]: true });
	} else if (effectIds.length) await actor.deleteEmbeddedDocuments('ActiveEffect', effectIds);
	if (itemIds.length) await actor.deleteEmbeddedDocuments('Item', itemIds);
	if (before && !staying.has(before.formId)) {
		await giveBackBeforeForm(actor, keepTempHp ? { ...before, tempHp: undefined } : before);
		if (!actor.isToken) await syncUnlinkedValues(actor, before);
	} else if (!before && shown && ended.has(shown.formId)) {
		await giveBackBeforeForm(actor, shown);
	}
	if (!change) await syncTokenSizes(actor);
}
