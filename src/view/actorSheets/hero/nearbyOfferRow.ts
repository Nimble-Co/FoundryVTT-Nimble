import type { NearbyAbility } from '#utils/companions/nearbyOffers.js';
import { plainText } from '../shared/plainText.ts';
import type { HeroRowView } from './heroRows.ts';
import type { HeroSheetContext } from './heroSource.ts';

const ACTIONS = 'NIMBLE.actorSheet.hero.actions';

function abilityFacts(offer: NearbyAbility, context: HeroSheetContext): HeroRowView['facts'] {
	const { localize, format } = context;
	const facts: HeroRowView['facts'] = [];
	const shared = 'NIMBLE.actorSheet.shared.facts';
	const assess = 'NIMBLE.ui.heroicActions.assess';
	const actor = localize(`${ACTIONS}.nearbyActor`);
	if (offer.checkSkill) {
		if (offer.successText)
			facts.push([localize(`${assess}.success`), offer.successText.replaceAll('{actor}', actor)]);
		if (offer.failureText)
			facts.push([localize(`${assess}.failure`), offer.failureText.replaceAll('{actor}', actor)]);
	}
	for (const damage of offer.damage ?? []) {
		const formula = damage.formula
			.replace(/@summonerLevel\b/g, localize(`${ACTIONS}.nearbyLevel`))
			.replace(
				/@checkTotal\b/g,
				format(`${ACTIONS}.nearbyTotal`, {
					skill: offer.checkSkill ? localize(`NIMBLE.skills.${offer.checkSkill}`) : '',
				}),
			);
		const type = context.labels.damageTypes[damage.damageType] ?? damage.damageType;
		facts.push([
			localize(`${shared}.damage`),
			type ? format(`${ACTIONS}.nearbyDamage`, { formula, type }) : formula,
		]);
	}
	const who = localize(`NIMBLE.rules.offerToNearby.whoMayUse.${offer.whoMayUse}`);
	const key = offer.range === 1 ? 'nearbyAdjacent' : 'nearbyRange';
	facts.push([
		localize(`${shared}.range`),
		format(`${ACTIONS}.${key}`, { who, range: String(offer.range) }),
	]);
	facts.push([
		localize(`${shared}.uses`),
		offer.usesPerCreature === 1
			? localize(`${ACTIONS}.nearbyOnce`)
			: format(`${ACTIONS}.nearbyUses`, { count: String(offer.usesPerCreature) }),
	]);
	return facts;
}

/**
 * A row for something a nearby creature is offering. It is not one of this hero's items, so it
 * carries the creature's name rather than pretending the hero owns it.
 */
export function nearbyOfferRow(
	offer: NearbyAbility,
	context: HeroSheetContext,
	companion?: { canUse: boolean },
): HeroRowView {
	const { localize, format } = context;
	const source = format(`${ACTIONS}.nearbyFrom`, { source: offer.sourceName });
	const check =
		offer.checkSkill && offer.checkDc != null
			? format('NIMBLE.ui.heroicActions.assess.checkVsDC', {
					skill: localize(`NIMBLE.skills.${offer.checkSkill}`),
					dc: String(offer.checkDc),
				})
			: '';

	return {
		id: offer.offerId,
		name: offer.name,
		img: offer.img,
		summary: check && companion ? check : [source, check].filter(Boolean).join(' · '),
		cost: { text: localize(`${ACTIONS}.replaces.${offer.replaces}`) },
		use: {
			kind: 'act',
			label: format('NIMBLE.actorSheet.parts.row.use', { name: offer.name }),
			intent:
				companion && !companion.canUse
					? {
							kind: 'chooseOfferUser',
							offerId: offer.offerId,
							itemUuid: offer.itemUuid,
							name: offer.name,
						}
					: { kind: 'useNearbyOffer', offerId: offer.offerId },
		},
		description: plainText(offer.description),
		facts: abilityFacts(offer, context),
		choice: null,
		edit: null,
		drag: null,
		fields: [],
	};
}
