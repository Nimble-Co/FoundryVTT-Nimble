import type { NearbyOffer } from '#utils/companions/nearbyOffers.js';
import type { HeroRowView } from './heroRows.ts';
import type { HeroSheetContext } from './heroSource.ts';

const ACTIONS = 'NIMBLE.actorSheet.hero.actions';

/**
 * A row for something a nearby creature is offering. It is not one of this hero's items, so it
 * carries the creature's name rather than pretending the hero owns it.
 */
export function nearbyOfferRow(offer: NearbyOffer, context: HeroSheetContext): HeroRowView {
	const { localize, format } = context;

	return {
		id: offer.offerId,
		name: offer.name,
		img: offer.img,
		summary: format(`${ACTIONS}.nearbyFrom`, { source: offer.sourceName }),
		cost: { text: localize(`${ACTIONS}.replaces.${offer.replaces}`) },
		use: {
			kind: 'act',
			label: format('NIMBLE.actorSheet.parts.row.use', { name: offer.name }),
			intent: { kind: 'useNearbyOffer', offerId: offer.offerId },
		},
		facts: [],
		choice: null,
		edit: null,
		drag: null,
		fields: [],
	};
}
