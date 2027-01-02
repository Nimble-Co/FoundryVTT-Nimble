import type { NearbyAbility } from '#utils/companions/nearbyOffers.js';
import type { SummonPool } from './activeSummons.js';
import type { SummonPresence } from './summonRules.js';

/** One cast in play, as the sheet reads it. */
export interface ActiveSummonLike {
	id: string;
	summonIdentifier: string;
	/** the item that was used */
	sourceName: string;
	creatureName: string;
	creatureImg: string;
	/** how the feature says this creature exists on the map */
	presence: SummonPresence | null;
	/** the cast put tokens on the scene */
	hasTokens: boolean;
	nearbyAbilities?: (NearbyAbility & { description: string })[];
	/** how many of the creature this cast still has out */
	count: number;
	pendingCount?: number;
	placementRange?: number | null;
	adjacentTarget?: string;
	usePools?: SummonPool[];
	endConditions?: import('./summonRules.js').SummonRules['endConditions'];
	manaSpent?: number;
	sceneId: string;
	sceneName: string;
	/** the cast stands on the scene the user is looking at */
	onThisScene: boolean;
}
