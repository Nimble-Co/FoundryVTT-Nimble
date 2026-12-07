import type { FreeUseHost } from '#types/cardEvent.d.ts';
import { TEMP_HP_KEPT_OPTION } from '../actor/effectTempHp.js';
import { beforeFormOf } from './beforeForm.js';
import { type FormEffect, type FormHolder, holdsForm, isOffForm } from './currentForm.js';
import { type FormEnding, formEndings } from './formEndings.js';
import { type FormEvent, sendFormEvents } from './formEvents.js';
import { type FormPart, formIdOf } from './formPart.js';
import { type GivingBackActor, giveBackBeforeForm } from './giveBackBeforeForm.js';
import type { FormEventRule } from './passingRules.js';
import { type ActorWithTokens, type SceneToken, syncTokenSizes } from './syncTokenSizes.js';
import { syncUnlinkedValues, type ValueToken } from './syncUnlinkedValues.js';

export interface TransformedActor extends FormHolder, ActorWithTokens, GivingBackActor {
	effects: Iterable<FormEffect>;
	uuid: string;
	name?: string | null;
	rules?: readonly FormEventRule[];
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

/** How a user ended a Form: with End transformation, and the card of that action. */
export interface FormEndOptions {
	byEndTransformation?: boolean;
	host?: FreeUseHost;
}

interface FinishOptions extends FormEndOptions {
	keepTokenSize?: boolean;
	keepTempHp?: boolean;
	/** False on a change of form, and when a start fails. */
	sendEvents?: boolean;
}

/**
 * Ends the Form with the effect `endingId`, each Form whose effect is off, and the parts of each Form
 * whose effect is gone. It reads what goes before the first write. It removes the effects first, with
 * the Form's own, then the items, then it gives back the values from before the Form, then it gives
 * the tokens their size. It can run again. With `keepTokenSize`, the next start sets the token size.
 * With `keepTempHp`, the temp HP linked to the ending Form stay and those from before it do not go back.
 * An end with no new Form sends You return to your normal form, and You use End transformation when
 * `byEndTransformation`, to the rules that passed before the Form went. An end that no one saw start,
 * such as one that stopped before a reload, sends nothing. Gives the rules that the end reached.
 */
export async function finishEnds(
	actor: TransformedActor,
	endingId?: string | null,
	{
		keepTokenSize = false,
		keepTempHp = false,
		sendEvents = true,
		byEndTransformation = false,
		host,
	}: FinishOptions = {},
): Promise<FormEnding | null> {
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
	for (const effect of effects) {
		if (effect.id && ended.has(effect.id) && holdsForm(effect))
			formEndings.note(actor, effect.id, host);
	}
	const kept = keepTempHp && endingId ? [{ [TEMP_HP_KEPT_OPTION]: endingId }] : [];
	if (effectIds.length) await actor.deleteEmbeddedDocuments('ActiveEffect', effectIds, ...kept);
	if (itemIds.length) await actor.deleteEmbeddedDocuments('Item', itemIds);
	let endedForm: string | null = null;
	if (before && !staying.has(before.formId)) {
		await giveBackBeforeForm(actor, keepTempHp ? { ...before, tempHp: undefined } : before);
		if (!actor.isToken) await syncUnlinkedValues(actor, before);
		endedForm = before.formId;
	} else if (!before && shown && ended.has(shown.formId)) {
		await giveBackBeforeForm(actor, shown);
		endedForm = shown.formId;
	}
	if (!keepTokenSize) await syncTokenSizes(actor);
	const ending = endedForm ? formEndings.take(endedForm) : null;
	for (const id of ended) formEndings.take(id);
	if (!ending || !sendEvents) return ending;
	const events: FormEvent[] = ['onReturnToNormal'];
	if (byEndTransformation) events.push('onEndTransformation');
	sendFormEvents(actor, events, { rules: ending.rules, host: ending.host ?? host });
	return ending;
}
