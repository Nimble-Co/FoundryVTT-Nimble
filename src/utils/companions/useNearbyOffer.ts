import { SYSTEM_ID } from '#system';
import type { SkillKeyType } from '#types/skillKey.js';
import collectNearbyOffers, { OFFER_USAGE_FLAG, offerUsageOf } from './collectNearbyOffers.js';
import { usageAfterTaking } from './nearbyOffers.js';
import offerSkillCheck from './offerSkillCheck.js';

interface OfferUser {
	id?: string | null;
	type?: string;
	getFlag?(scope: string, key: string): unknown;
	setFlag?(scope: string, key: string, value: unknown): Promise<unknown>;
}

interface UsableItem {
	activate?(): Promise<unknown>;
	use?(): Promise<unknown>;
}

/**
 * Takes an offer a nearby creature is making.
 *
 * The item belongs to the creature making the offer and is used from there, so its formulas read
 * that creature rather than the one taking it up: Stompy's damage is Stompy's. Only the record of
 * having taken it goes on the taker.
 */
export default async function useNearbyOffer(actor: OfferUser, offerId: string): Promise<void> {
	const offer = collectNearbyOffers(actor as never).find((entry) => entry.offerId === offerId);
	if (!offer) return;

	const item = (await fromUuid(offer.itemUuid)) as UsableItem | null;
	if (!item) return;

	// The check belongs to whoever is setting the creature off, so it rolls here rather than on
	// the creature making the offer, which may be a monster with no skills at all.
	if (offer.checkSkill) {
		await offerSkillCheck(
			actor as never,
			offer.checkSkill as SkillKeyType,
			offer.checkDc,
			offer.sourceName,
		);
	}

	await (item.activate?.() ?? item.use?.());
	await actor.setFlag?.(
		SYSTEM_ID,
		OFFER_USAGE_FLAG,
		usageAfterTaking(offerUsageOf(actor), offerId),
	);
}
