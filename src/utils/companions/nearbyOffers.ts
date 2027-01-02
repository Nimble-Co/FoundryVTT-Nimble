/** Who a nearby offer is open to. "ANY creature" in the book means any, enemies included. */
export const OFFER_WHO_MAY_USE = ['any', 'allies', 'heroes'] as const;

/** What using a nearby offer costs the creature that takes it. */
export const OFFER_REPLACES = ['attack', 'action', 'free'] as const;

export type OfferWhoMayUse = (typeof OFFER_WHO_MAY_USE)[number];
export type OfferReplaces = (typeof OFFER_REPLACES)[number];

/** One offered item, with everything needed to decide whether this creature may take it. */
export interface NearbyOfferCandidate {
	/** unique to the offering token, so a second Stompy is a second chance to use it */
	offerId: string;
	itemUuid: string;
	name: string;
	img: string;
	/** the creature making the offer */
	sourceName: string;
	range: number;
	whoMayUse: OfferWhoMayUse;
	usesPerCreature: number;
	replaces: OfferReplaces;
	/** the skill the offer asks the taker to check, when it asks for one */
	checkSkill: string | null;
	checkDc: number | null;
	successText?: string;
	failureText?: string;
	/** spaces between the offering token and the creature being offered it */
	distance: number;
	/** the two tokens are on the same side */
	isAlly: boolean;
	/** the creature being offered it is a player character */
	isHero: boolean;
	/** how many times this creature has already taken this offer */
	usedCount: number;
}

export interface NearbyAbility {
	offerId: string;
	itemUuid: string;
	name: string;
	img: string;
	sourceName: string;
	replaces: OfferReplaces;
	checkSkill: string | null;
	checkDc: number | null;
}

export interface NearbyOffer extends NearbyAbility {
	successText?: string;
	failureText?: string;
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
		.map((candidate) => ({
			offerId: candidate.offerId,
			itemUuid: candidate.itemUuid,
			name: candidate.name,
			img: candidate.img,
			sourceName: candidate.sourceName,
			replaces: candidate.replaces,
			checkSkill: candidate.checkSkill,
			checkDc: candidate.checkDc,
			successText: candidate.successText,
			failureText: candidate.failureText,
			usesLeft: candidate.usesPerCreature - candidate.usedCount,
		}));
}

/** The record of what a creature has already taken, keyed by offer. */
export type OfferUsage = Record<string, number>;

export function usageAfterTaking(usage: OfferUsage, offerId: string): OfferUsage {
	return { ...usage, [offerId]: (usage[offerId] ?? 0) + 1 };
}
