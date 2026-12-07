import { systemHookName } from '#system';
import type { FreeUseHost } from '#types/cardEvent.d.ts';
import { type EventActor, type FormEventRule, passingRules } from './passingRules.js';

/** The rule triggers of a Form: You transform, You change form, You return to your normal form, You use End transformation. */
export const FORM_EVENTS = [
	'onTransform',
	'onChangeForm',
	'onReturnToNormal',
	'onEndTransformation',
] as const;

export type FormEvent = (typeof FORM_EVENTS)[number];

/**
 * Sends the events of a Form to `rules`, which passed their conditions when the events happened. With
 * no host, their lines go on a card of their own, made only when a rule has something to use.
 */
export function sendFormEvents(
	actor: EventActor,
	events: readonly FormEvent[],
	{ rules = passingRules(actor), host }: { rules?: FormEventRule[]; host?: FreeUseHost } = {},
): void {
	if (!events.length || !rules.length) return;
	const heading = {
		key: `NIMBLE.transformation.events.heading.${events.at(-1)}`,
		data: { name: actor.name ?? '' },
	};
	// @ts-expect-error - formEvent is a custom Nimble hook
	Hooks.callAll(systemHookName('formEvent'), {
		actor,
		events,
		rules,
		host: host ?? { moment: { key: `once:${foundry.utils.randomID()}`, heading } },
	});
}
