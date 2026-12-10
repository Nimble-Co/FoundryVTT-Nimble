import { describe, expect, it } from 'vitest';
import {
	availableNearbyOffers,
	type NearbyOfferCandidate,
	usageAfterTaking,
} from '../nearbyOffers.js';

const stomp = (overrides: Partial<NearbyOfferCandidate> = {}): NearbyOfferCandidate => ({
	offerId: 'token-stompy:stomp',
	itemUuid: 'Item.stompysStomp',
	name: "Stompy's Stomp",
	img: 'icons/svg/hazard.svg',
	sourceName: 'Stompy',
	range: 6,
	whoMayUse: 'any',
	usesPerCreature: 1,
	replaces: 'attack',
	checkSkill: 'influence',
	checkDc: 10,
	distance: 3,
	isAlly: true,
	isHero: true,
	usedCount: 0,
	...overrides,
});

const names = (candidates: NearbyOfferCandidate[]) =>
	availableNearbyOffers(candidates).map((offer) => offer.name);

describe('availableNearbyOffers', () => {
	it('offers the ability to a creature standing inside the range', () => {
		expect(names([stomp({ distance: 6 })])).toEqual(["Stompy's Stomp"]);
	});

	it('does not offer it to a creature a space too far away', () => {
		expect(names([stomp({ distance: 7 })])).toEqual([]);
	});

	it('offers it to an enemy, because the book says ANY creature', () => {
		// "ANY creature within 6 spaces of Stompy can use this ability once instead of an attack."
		expect(names([stomp({ isAlly: false, isHero: false })])).toEqual(["Stompy's Stomp"]);
	});

	it('keeps an allies-only offer away from an enemy', () => {
		expect(names([stomp({ whoMayUse: 'allies', isAlly: false })])).toEqual([]);
	});

	it('keeps a heroes-only offer away from a monster', () => {
		expect(names([stomp({ whoMayUse: 'heroes', isHero: false })])).toEqual([]);
	});

	it('stops offering once the creature has taken it', () => {
		expect(names([stomp({ usedCount: 1 })])).toEqual([]);
	});

	it('still offers it when the creature has uses left', () => {
		const offers = availableNearbyOffers([stomp({ usesPerCreature: 2, usedCount: 1 })]);

		expect(offers[0].usesLeft).toBe(1);
	});

	it('gives a creature a fresh chance at a second summoning of the same creature', () => {
		// The offer is keyed by the offering token, so a new Stompy is a new offer.
		const first = stomp({ offerId: 'token-a:stomp', usedCount: 1 });
		const second = stomp({ offerId: 'token-b:stomp', usedCount: 0 });

		expect(names([first, second])).toEqual(["Stompy's Stomp"]);
	});
});

describe('usageAfterTaking', () => {
	it('counts the first use', () => {
		expect(usageAfterTaking({}, 'stomp')).toEqual({ stomp: 1 });
	});

	it('counts a second use of the same offer', () => {
		expect(usageAfterTaking({ stomp: 1 }, 'stomp')).toEqual({ stomp: 2 });
	});

	it('leaves other offers alone', () => {
		expect(usageAfterTaking({ other: 2 }, 'stomp')).toEqual({ other: 2, stomp: 1 });
	});
});

describe('a check the offer asks for', () => {
	it('carries the skill and DC through to the creature taking it', () => {
		// "Make a DC 10 Influence check" is addressed to whoever sets Stompy off.
		const [offer] = availableNearbyOffers([stomp()]);

		expect(offer.checkSkill).toBe('influence');
		expect(offer.checkDc).toBe(10);
	});

	it('asks for no check when the offer states none', () => {
		const [offer] = availableNearbyOffers([stomp({ checkSkill: null, checkDc: null })]);

		expect(offer.checkSkill).toBeNull();
	});
});
