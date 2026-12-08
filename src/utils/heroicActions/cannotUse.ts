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
	/** The effect id of the Form that the rule is part of. */
	formId?: string;
}

type Holder = { system?: unknown; reactive?: { system?: unknown } } | null | undefined;

/** The entries of the creature. A document is read through `reactive`, so a sheet or card updates when a rule goes. */
function entriesOf(actor: Holder): CannotUseEntry[] {
	const live = actor?.reactive ?? actor;
	const entries = (live?.system as Record<string, unknown> | undefined)?.[CANNOT_USE_PATH];
	return Array.isArray(entries) ? (entries as CannotUseEntry[]) : [];
}

/**
 * Why the creature cannot use one of these reactions, or null when it can use them all. With
 * `exceptActorTransform`, the rules of that Form do not count.
 */
export function cannotUseReason(
	actor: Holder,
	actions: readonly HeroicReactionKey[],
	{ exceptActorTransform = null }: { exceptActorTransform?: string | null } = {},
): string | null {
	const entries = entriesOf(actor).filter(
		(entry) => !exceptActorTransform || entry.formId !== exceptActorTransform,
	);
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
export function refuseIfCannotUse(actor: Holder, actions: readonly HeroicReactionKey[]): boolean {
	const reason = cannotUseReason(actor, actions);
	if (reason) ui.notifications?.warn(reason);
	return reason !== null;
}
