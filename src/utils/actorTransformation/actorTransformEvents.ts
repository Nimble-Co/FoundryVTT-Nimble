import { systemHookName } from '#system';
import type { FreeUseHost } from '#types/cardEvent.d.ts';
import { type ActorTransformEventRule, type EventActor, passingRules } from './passingRules.js';

/** The rule triggers of a Form: You transform, You change form, You return to your normal form, You use End transformation. */
export const ACTOR_TRANSFORM_EVENTS = [
	'onTransform',
	'onChangeForm',
	'onReturnToNormal',
	'onEndTransformation',
] as const;

export type ActorTransformEvent = (typeof ACTOR_TRANSFORM_EVENTS)[number];

/**
 * Sends the events of a Form to `rules`, which passed their conditions when the events happened. With
 * no host, their lines go on a card of their own, made only when a rule has something to use. A start
 * or a change names the effect of the Form that it started.
 */
export function sendActorTransformEvents(
	actor: EventActor,
	events: readonly ActorTransformEvent[],
	{
		rules = passingRules(actor),
		host,
		startedActorTransform,
	}: { rules?: ActorTransformEventRule[]; host?: FreeUseHost; startedActorTransform?: string } = {},
): void {
	if (!events.length || !rules.length) return;
	const heading = {
		key: `NIMBLE.transformation.events.heading.${events.at(-1)}`,
		data: { name: actor.name ?? '' },
	};
	// @ts-expect-error - actorTransformEvent is a custom Nimble hook
	Hooks.callAll(systemHookName('actorTransformEvent'), {
		actor,
		events,
		rules,
		host: host ?? { moment: { key: `once:${foundry.utils.randomID()}`, heading } },
		...(startedActorTransform ? { startedActorTransform } : {}),
	});
}
