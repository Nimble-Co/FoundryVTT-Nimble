import localize from '#utils/localize.js';
import {
	getHeroicReactionLabelKey,
	type HeroicReactionKey,
} from '../incomingReactions/heroicActions.js';

/** Where the Cannot use rules of a creature put what they stop, on its system data. */
export const CANNOT_USE_PATH = 'cannotUse';

export interface CannotUseEntry {
	actions: HeroicReactionKey[];
	source: string;
}

function entriesOf(actor: { system?: unknown } | null | undefined): CannotUseEntry[] {
	const entries = (actor?.system as Record<string, unknown> | undefined)?.[CANNOT_USE_PATH];
	return Array.isArray(entries) ? (entries as CannotUseEntry[]) : [];
}

/** Why the creature cannot use one of these reactions, or null when it can use them all. */
export function cannotUseReason(
	actor: { system?: unknown } | null | undefined,
	actions: readonly HeroicReactionKey[],
): string | null {
	const entries = entriesOf(actor);
	for (const action of actions) {
		const entry = entries.find((each) => each.actions.includes(action));
		if (entry) {
			return localize('NIMBLE.cannotUse.reason', {
				source: entry.source,
				action: localize(getHeroicReactionLabelKey(action)),
			});
		}
	}
	return null;
}

/** Warns with the reason when a Cannot use rule stops one of these reactions. True when it does. */
export function refuseIfCannotUse(
	actor: { system?: unknown } | null | undefined,
	actions: readonly HeroicReactionKey[],
): boolean {
	const reason = cannotUseReason(actor, actions);
	if (reason) ui.notifications.warn(reason);
	return reason !== null;
}
