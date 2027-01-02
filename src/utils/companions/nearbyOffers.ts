/** Who a nearby offer is open to. "ANY creature" in the book means any, enemies included. */
export const OFFER_WHO_MAY_USE = ['any', 'allies', 'heroes'] as const;

/** What using a nearby offer costs the creature that takes it. */
export const OFFER_REPLACES = ['attack', 'action', 'free'] as const;

export type OfferWhoMayUse = (typeof OFFER_WHO_MAY_USE)[number];
export type OfferReplaces = (typeof OFFER_REPLACES)[number];

/** One ability on the source token, independent of who can use it right now. */
export interface NearbyAbility {
	offerId: string;
	itemUuid: string;
	name: string;
	img: string;
	sourceName: string;
	replaces: OfferReplaces;
	checkSkill: string | null;
	checkDc: number | null;
	successText?: string;
	failureText?: string;
	description?: string;
	damage?: { formula: string; damageType: string }[];
	range: number;
	whoMayUse: OfferWhoMayUse;
	usesPerCreature: number;
}

export interface NearbyOfferCandidate extends NearbyAbility {
	distance: number;
	isAlly: boolean;
	isHero: boolean;
	usedCount: number;
}

export interface NearbyOffer extends NearbyAbility {
	usesLeft: number;
}

function mayUse(candidate: NearbyOfferCandidate): boolean {
	if (candidate.whoMayUse === 'allies') return candidate.isAlly;
	if (candidate.whoMayUse === 'heroes') return candidate.isHero;
	return true;
}

/**
 * The offers a creature can take right now.
 *
 * Nothing is stored on the creature being offered the item: standing close enough is the whole
 * qualification, so walking away takes the offer back without anything having to clean up.
 */
export function availableNearbyOffers(candidates: readonly NearbyOfferCandidate[]): NearbyOffer[] {
	return candidates
		.filter((candidate) => candidate.distance <= candidate.range)
		.filter(mayUse)
		.filter((candidate) => candidate.usedCount < candidate.usesPerCreature)
		.map(({ distance: _distance, isAlly: _ally, isHero: _hero, usedCount, ...ability }) => ({
			...ability,
			usesLeft: ability.usesPerCreature - usedCount,
		}));
}

/** The record of what a creature has already taken, keyed by offer. */
export type OfferUsage = Record<string, number>;

export function usageAfterTaking(usage: OfferUsage, offerId: string): OfferUsage {
	return { ...usage, [offerId]: (usage[offerId] ?? 0) + 1 };
}
