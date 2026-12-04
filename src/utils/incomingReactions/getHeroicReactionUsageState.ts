import { isActionTrackingAutomationEnabled } from '../../settings/automationSettings.js';
import { isCombatantDead } from '../combat/isCombatantDead.js';
import { isCombatStarted } from '../combat/isCombatStarted.js';
import { cannotUseReason as reasonOfCannotUse } from '../heroicActions/cannotUse.js';
import {
	canOwnerUseHeroicReaction,
	getHeroicReactionAvailability,
	type HeroicReactionKey,
} from './heroicActions.js';
import resolveHeroicReactionActionCost from './resolveHeroicReactionActionCost.js';

export type HeroicReactionUsageBlockedReason =
	| 'outsideCombat'
	| 'dead'
	| 'spent'
	| 'notOwner'
	| 'activeTurn'
	| 'noActions'
	| 'notUsable'
	| 'cannotUse';

const SOFT_BLOCK_REASONS = new Set<HeroicReactionUsageBlockedReason>([
	'spent',
	'noActions',
	'activeTurn',
]);

export function isSoftBlockedReason(reason: HeroicReactionUsageBlockedReason | null): boolean {
	return reason !== null && SOFT_BLOCK_REASONS.has(reason);
}

interface GetHeroicReactionUsageStateParams {
	combat: Combat | null;
	combatant: Combatant.Implementation | null | undefined;
	reactionKeys: HeroicReactionKey[];
	/** The creature that reacts, when it has no combatant. Else the combatant's actor. */
	actor?: { system?: unknown } | null;
}

function getCombatantId(combatant: Combatant.Implementation | null | undefined): string | null {
	return combatant?.id ?? combatant?._id ?? null;
}

function getCombatantCurrentActions(
	combatant: Combatant.Implementation | null | undefined,
): number {
	if (!combatant) return 0;

	const value = foundry.utils.getProperty(combatant, 'system.actions.base.current');
	return Number.isFinite(value) ? Math.max(0, Number(value)) : 0;
}

function normalizeReactionKeys(reactionKeys: HeroicReactionKey[]): HeroicReactionKey[] {
	return Array.from(new Set(reactionKeys));
}

export function getHeroicReactionUsageState({
	combat,
	combatant,
	reactionKeys,
	actor,
}: GetHeroicReactionUsageStateParams) {
	const normalizedReactionKeys = normalizeReactionKeys(reactionKeys);
	// Actor-dependent: the combatant's actor may carry `actionCost` rules that
	// discount or reprice reactions. Cost only — the availability flags below
	// stay authoritative for the once-per-round limit.
	const requiredActions = resolveHeroicReactionActionCost(
		combatant?.actor as unknown as Parameters<typeof resolveHeroicReactionActionCost>[0],
		normalizedReactionKeys,
	);
	const currentActions = getCombatantCurrentActions(combatant);
	const activeCombatantId = combat?.combatant?.id ?? combat?.combatant?._id ?? null;
	const combatantId = getCombatantId(combatant);
	const isAvailable =
		combatant != null &&
		normalizedReactionKeys.length > 0 &&
		normalizedReactionKeys.every((reactionKey) =>
			getHeroicReactionAvailability(combatant, reactionKey),
		);
	const isActiveTurn =
		!!combat &&
		!!combatant &&
		isCombatStarted(combat) &&
		activeCombatantId !== null &&
		activeCombatantId === combatantId;

	let blockedReason: HeroicReactionUsageBlockedReason | null = null;
	const cannotUseReason = reasonOfCannotUse(actor ?? combatant?.actor, normalizedReactionKeys);

	if (cannotUseReason) {
		blockedReason = 'cannotUse';
	} else if (!combat || !combatant || !isCombatStarted(combat)) {
		blockedReason = 'outsideCombat';
	} else if (isCombatantDead(combatant)) {
		blockedReason = 'dead';
	} else if (!isAvailable) {
		blockedReason = 'spent';
	} else if (
		!normalizedReactionKeys.every((reactionKey) => canOwnerUseHeroicReaction(reactionKey))
	) {
		blockedReason = 'notUsable';
	} else if (!game.user?.isGM && !combatant.actor?.isOwner) {
		blockedReason = 'notOwner';
	} else if (isActiveTurn) {
		blockedReason = 'activeTurn';
	} else if (isActionTrackingAutomationEnabled() && currentActions < requiredActions) {
		blockedReason = 'noActions';
	}

	return {
		canUse: blockedReason === null,
		blockedReason,
		cannotUseReason,
		currentActions,
		isActiveTurn,
		isAvailable,
		reactionKeys: normalizedReactionKeys,
		requiredActions,
	};
}
