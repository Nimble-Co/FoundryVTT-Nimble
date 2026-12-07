import {
	getHeroicReactionUsageState,
	isSoftBlockedReason,
} from '#utils/incomingReactions/getHeroicReactionUsageState.js';
import type { ReactionSpend } from '#utils/incomingReactions/giveBackReactions.js';
import type { IncomingReactionEntry } from '#utils/incomingReactions/incomingReactionEntry.ts';
import showReactionConfirmation from '../../../utils/incomingReactions/showReactionConfirmation.js';
import localize from '../../../utils/localize.js';

/** What spending an Interpose took. `spent` is null when there was nothing to spend. */
export interface InterposeSpend {
	spent: ReactionSpend | null;
}

const NOTHING_SPENT: InterposeSpend = { spent: null };

/**
 * Spend the Interpose through the combat's reaction bookkeeping (with the
 * usual already-spent confirmation) before relaying the redirect. A rule that
 * gives the Interpose a longer range does not change its cost (Core:492,
 * Core:512). Outside combat there is nothing to spend. With `force`, the
 * caller has already confirmed a bent limit. Null when it was not spent; else
 * what it took, so a refusal can give it back.
 */
export async function spendInterpose(
	entry: IncomingReactionEntry,
	options: { force?: boolean } = {},
): Promise<InterposeSpend | null> {
	const combat = game.combat as
		| (Combat & {
				useHeroicReactions?: (
					combatantId: string,
					reactionKeys: string[],
					options?: { force?: boolean },
				) => Promise<boolean>;
		  })
		| null;
	if (!combat?.started || !combat.useHeroicReactions) return NOTHING_SPENT;

	const tokenDoc = entry.tokenUuid
		? (fromUuidSync(entry.tokenUuid) as TokenDocument.Implementation | null)
		: null;
	const combatant = tokenDoc
		? (combat.combatants.find((c) => c.tokenId === tokenDoc.id) ?? null)
		: null;
	if (!combatant?.id) return NOTHING_SPENT;
	const combatantId = combatant.id;
	const actions = () =>
		Number(foundry.utils.getProperty(combatant, 'system.actions.base.current') ?? 0);
	const before = actions();
	const spend = async (force: boolean): Promise<InterposeSpend | null> => {
		const used = await combat.useHeroicReactions?.(
			combatantId,
			['interpose'],
			...(force ? [{ force: true }] : []),
		);
		if (!used) return null;
		return {
			spent: {
				combatantId,
				reactionKeys: ['interpose'],
				actionsSpent: Math.max(0, before - actions()),
			},
		};
	};
	if (options.force) return spend(true);

	const used = await spend(false);
	if (used) return used;

	const usageState = getHeroicReactionUsageState({
		combat,
		combatant,
		reactionKeys: ['interpose'],
	});
	if (!isSoftBlockedReason(usageState.blockedReason)) return null;

	const confirmed = await showReactionConfirmation({
		reactionName: localize('NIMBLE.ui.heroicActions.reactionLabels.interpose'),
		spentReactionNames: localize('NIMBLE.ui.heroicActions.reactionLabels.interpose'),
		noActions: usageState.blockedReason === 'noActions',
		hasSpentReactions: usageState.blockedReason === 'spent',
		isActiveTurn: usageState.blockedReason === 'activeTurn',
	});
	if (!confirmed) return null;

	return spend(true);
}
