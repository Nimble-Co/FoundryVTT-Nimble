import { SYSTEM_ID } from '#system';
import type { MeasurableTokenDocument } from '#types/movement.js';
import type { OfferToNearbyRule } from '../../models/rules/offerToNearby.js';
import { rulesOfType } from '../actor/actorRules.js';
import { areAllies } from '../movement/alliesWithin.js';
import { spacesBetween } from '../movement/spacesBetween.js';
import {
	availableNearbyOffers,
	type NearbyOffer,
	type NearbyOfferCandidate,
	type OfferUsage,
} from './nearbyOffers.js';

export const OFFER_USAGE_FLAG = 'nearbyOfferUses';

interface OfferActor {
	type?: string;
	items?: Iterable<{ uuid?: string; name?: string | null; img?: string | null }>;
	getFlag?(scope: string, key: string): unknown;
}

export function offerUsageOf(actor: OfferActor | null | undefined): OfferUsage {
	const stored = actor?.getFlag?.(SYSTEM_ID, OFFER_USAGE_FLAG);
	if (!stored || typeof stored !== 'object') return {};
	return Object.fromEntries(
		Object.entries(stored as Record<string, unknown>).filter(
			([, value]) => typeof value === 'number',
		),
	) as OfferUsage;
}

/** The token of a creature on the scene being looked at, when it has one. */
function tokenOf(actorId: string): TokenDocument | null {
	const tokens = canvas?.scene?.tokens ?? [];
	for (const token of tokens) {
		if ((token as { actorId?: string | null }).actorId === actorId) return token as TokenDocument;
	}
	return null;
}

/**
 * The items nearby creatures are offering this one.
 *
 * Worked out from where the tokens stand right now, so nothing is written to anybody when a
 * creature comes into range and nothing has to be cleaned up when it leaves.
 */
export default function collectNearbyOffers(
	actor: OfferActor & { id?: string | null },
): NearbyOffer[] {
	const myToken = tokenOf(actor.id ?? '');
	if (!myToken) return [];

	const usage = offerUsageOf(actor);
	const candidates: NearbyOfferCandidate[] = [];

	for (const token of canvas?.scene?.tokens ?? []) {
		const offering = token as TokenDocument & { id?: string | null; actor?: OfferActor | null };
		if (offering.id === myToken.id) continue;
		const sourceActor = offering.actor;
		if (!sourceActor?.items) continue;

		const rules = rulesOfType(sourceActor as never, 'offerToNearby') as OfferToNearbyRule[];
		if (!rules.length) continue;

		const distance = spacesBetween(
			offering as unknown as MeasurableTokenDocument,
			myToken as unknown as MeasurableTokenDocument,
		);

		for (const rule of rules) {
			const item = (rule as unknown as { item?: { uuid?: string; name?: string; img?: string } })
				.item;
			if (!item?.uuid) continue;

			const offerId = `${offering.id}:${item.uuid}`;
			candidates.push({
				offerId,
				itemUuid: item.uuid,
				name: item.name ?? '',
				img: item.img ?? '',
				sourceName: (offering as { name?: string | null }).name ?? '',
				range: rule.resolvedRange(),
				whoMayUse: rule.whoMayUse,
				usesPerCreature: rule.usesPerCreature,
				replaces: rule.replaces,
				checkSkill: rule.checkSkill,
				checkDc: rule.resolvedCheckDc(),
				distance,
				isAlly: areAllies(offering as TokenDocument, myToken),
				isHero: actor.type === 'character',
				usedCount: usage[offerId] ?? 0,
			});
		}
	}

	return availableNearbyOffers(candidates);
}
