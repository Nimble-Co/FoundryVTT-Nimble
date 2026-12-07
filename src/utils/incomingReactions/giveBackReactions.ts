import { buildCombatantActionDeltaUpdate } from '../combat/requestCombatantActionDelta.js';
import {
	getHeroicReactionAvailabilityUpdate,
	HEROIC_REACTIONS,
	type HeroicReactionKey,
} from './heroicActions.js';

/** The heroic reactions and actions a reaction spent, so a refusal can give them back. */
export interface ReactionSpend {
	combatantId: string;
	reactionKeys: HeroicReactionKey[];
	actionsSpent: number;
}

function isReactionKey(key: unknown): key is HeroicReactionKey {
	return (HEROIC_REACTIONS as readonly unknown[]).includes(key);
}

/** The spend in a socket payload, or null when it is not one. */
export function reactionSpendFrom(raw: unknown): ReactionSpend | null {
	const spend = raw as Partial<Record<keyof ReactionSpend, unknown>> | null | undefined;
	if (!spend || typeof spend.combatantId !== 'string' || !spend.combatantId) return null;
	const reactionKeys = Array.isArray(spend.reactionKeys)
		? spend.reactionKeys.filter(isReactionKey)
		: [];
	const actions = Number(spend.actionsSpent);
	const actionsSpent = Number.isInteger(actions) && actions > 0 ? actions : 0;
	return { combatantId: spend.combatantId, reactionKeys, actionsSpent };
}

/** Give a combatant of the current combat back the reactions and actions a refused reaction spent. */
export async function giveBackReactions(spend: {
	combatantId: string | null;
	reactionKeys: readonly string[];
	actionsSpent: number | null;
}): Promise<void> {
	const combat = game.combat;
	const combatant = spend.combatantId ? combat?.combatants.get(spend.combatantId) : null;
	if (!combat || !combatant) return;
	const update: Record<string, unknown> = { _id: combatant.id };
	for (const key of spend.reactionKeys.filter(isReactionKey)) {
		Object.assign(update, getHeroicReactionAvailabilityUpdate(key, true));
	}
	if (spend.actionsSpent) {
		Object.assign(
			update,
			buildCombatantActionDeltaUpdate(combatant, {
				currentDelta: spend.actionsSpent,
				pendingDelta: 0,
			}),
		);
	}
	await combat.updateEmbeddedDocuments('Combatant', [update]);
}
