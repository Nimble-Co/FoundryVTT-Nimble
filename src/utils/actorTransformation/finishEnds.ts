import type { FreeUseHost } from '#types/cardEvent.d.ts';
import { TEMP_HP_KEPT_OPTION } from '../actor/effectTempHp.js';
import { type ActorTransformEnding, actorTransformEndings } from './actorTransformEndings.js';
import { type ActorTransformEvent, sendActorTransformEvents } from './actorTransformEvents.js';
import { type ActorTransformPart, actorTransformIdOf } from './actorTransformPart.js';
import { beforeActorTransformOf } from './beforeActorTransform.js';
import {
	type ActorTransformEffect,
	type ActorTransformHolder,
	holdsActorTransform,
	isOffActorTransform,
} from './currentActorTransform.js';
import {
	type GivingBackActor,
	giveBackBeforeActorTransform,
} from './giveBackBeforeActorTransform.js';
import type { ActorTransformEventRule } from './passingRules.js';
import { type ActorWithTokens, type SceneToken, syncTokenSizes } from './syncTokenSizes.js';
import { syncUnlinkedValues, type ValueToken } from './syncUnlinkedValues.js';

export interface TransformedActor extends ActorTransformHolder, ActorWithTokens, GivingBackActor {
	effects: Iterable<ActorTransformEffect>;
	uuid: string;
	name?: string | null;
	rules?: readonly ActorTransformEventRule[];
	flags?: object | null;
	/** The actor of an unlinked token, whose own data is in the delta of its token. */
	isToken?: boolean;
	items: Iterable<ActorTransformPart>;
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

const idsOf = <Part extends ActorTransformPart>(
	documents: Iterable<Part>,
	accept: (part: Part) => boolean,
) => [...documents].flatMap((part) => (part.id && accept(part) ? [part.id] : []));

/** How a user ended a Form: with End transformation, and the card of that action. */
export interface ActorTransformEndOptions {
	byEndActorTransformation?: boolean;
	host?: FreeUseHost;
}

interface FinishOptions extends ActorTransformEndOptions {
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
 * `byEndActorTransformation`, to the rules that passed before the Form went. An end that no one saw start,
 * such as one that stopped before a reload, sends nothing. Gives the rules that the end reached.
 */
export async function finishEnds(
	actor: TransformedActor,
	endingId?: string | null,
	{
		keepTokenSize = false,
		keepTempHp = false,
		sendEvents = true,
		byEndActorTransformation = false,
		host,
	}: FinishOptions = {},
): Promise<ActorTransformEnding | null> {
	const effects = [...actor.effects];
	const ended = new Set(
		idsOf(effects, (effect) => effect.id === endingId || isOffActorTransform(effect)),
	);
	const staying = new Set(idsOf(effects, (effect) => !ended.has(effect.id ?? '')));
	const isGoing = (part: ActorTransformPart) => {
		const formId = actorTransformIdOf(part);
		return ended.has(part.id ?? '') || (!!formId && !staying.has(formId));
	};
	const effectIds = idsOf(effects, isGoing);
	const itemIds = idsOf(actor.items, isGoing);
	// The actor of a token also shows the record of its base actor, which it does not hold.
	const before = beforeActorTransformOf(ownData(actor));
	const shown = actor.isToken ? beforeActorTransformOf(actor) : null;
	for (const effect of effects) {
		if (effect.id && ended.has(effect.id) && holdsActorTransform(effect))
			actorTransformEndings.note(actor, effect.id, host);
	}
	const kept = keepTempHp && endingId ? [{ [TEMP_HP_KEPT_OPTION]: endingId }] : [];
	if (effectIds.length) await actor.deleteEmbeddedDocuments('ActiveEffect', effectIds, ...kept);
	if (itemIds.length) await actor.deleteEmbeddedDocuments('Item', itemIds);
	let endedActorTransform: string | null = null;
	if (before && !staying.has(before.formId)) {
		await giveBackBeforeActorTransform(
			actor,
			keepTempHp ? { ...before, tempHp: undefined } : before,
		);
		if (!actor.isToken) await syncUnlinkedValues(actor, before);
		endedActorTransform = before.formId;
	} else if (!before && shown && ended.has(shown.formId)) {
		await giveBackBeforeActorTransform(actor, shown);
		endedActorTransform = shown.formId;
	}
	if (!keepTokenSize) await syncTokenSizes(actor);
	const ending = endedActorTransform ? actorTransformEndings.take(endedActorTransform) : null;
	for (const id of ended) actorTransformEndings.take(id);
	if (!ending || !sendEvents) return ending;
	const events: ActorTransformEvent[] = ['onReturnToNormal'];
	if (byEndActorTransformation) events.push('onEndTransformation');
	sendActorTransformEvents(actor, events, { rules: ending.rules, host: ending.host ?? host });
	return ending;
}
