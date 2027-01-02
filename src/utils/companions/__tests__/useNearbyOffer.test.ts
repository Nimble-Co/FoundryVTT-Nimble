import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';

// The shared setup loads the summon flow before this test installs its roll mocks.
vi.hoisted(() => vi.resetModules());

vi.mock('../collectNearbyOffers.js', () => ({
	default: vi.fn(),
	OFFER_USAGE_FLAG: 'nearbyOfferUses',
	offerUsageOf: vi.fn(() => ({})),
}));

vi.mock('../offerSkillCheck.js', () => ({
	default: vi.fn(),
}));

import collectNearbyOffers from '../collectNearbyOffers.js';
import offerSkillCheck from '../offerSkillCheck.js';
import useNearbyOffer, { usePlacementAbilities } from '../useNearbyOffer.js';

const OFFER_ID = 'stompy-token:Item.stomp';

function setWorldActors(actors: unknown) {
	(globalThis as unknown as { game: { actors: unknown } }).game.actors = actors;
}

const offer = {
	offerId: OFFER_ID,
	itemUuid: 'Item.stomp',
	checkSkill: 'influence',
	checkDc: 10,
	successText: '{actor} chooses the direction.',
	failureText: 'Move toward {actor}.',
	sourceName: 'Stompy',
	name: "Stompy's Stomp",
};

function hero(name: string, level: number, tokenIds: string[] = []) {
	return {
		name,
		levels: { character: level },
		getFlag: (_scope: string, key: string) =>
			key === 'activeSummons' ? [{ id: 'cast', summonIdentifier: 'stompy', tokenIds }] : undefined,
	};
}

describe('useNearbyOffer', () => {
	const activate = vi.fn(async () => ({ id: 'card' }));
	const setFlag = vi.fn(async () => undefined);

	beforeEach(() => {
		vi.clearAllMocks();
		activate.mockResolvedValue({ id: 'card' });
		vi.mocked(collectNearbyOffers).mockReturnValue([offer] as never);
		vi.stubGlobal('fromUuid', async () => ({
			name: "Stompy's Stomp",
			activate,
			system: {
				activation: {
					effects: [{ type: 'damage', formula: '@summonerLevel + @checkTotal' }],
				},
			},
		}));
	});

	it('starts only the placed creature’s configured ability for its summoner', async () => {
		const summoner = { ...hero('Lyra', 9, ['new']), setFlag };
		setWorldActors([summoner]);
		const rule = { type: 'offerToNearby', item: { uuid: offer.itemUuid }, useOnPlacement: true };
		const token = { id: 'new', actor: { rules: [rule] } };
		vi.stubGlobal('canvas', { scene: { tokens: new Map([['new', token]]) } });
		vi.mocked(collectNearbyOffers).mockReturnValue([
			{ ...offer, offerId: 'new:other', itemUuid: 'Item.other' },
			{ ...offer, offerId: 'new:stomp' },
		] as never);
		vi.mocked(offerSkillCheck).mockResolvedValue({ kind: 'rolled', total: 12 });
		await usePlacementAbilities(summoner, ['new']);
		expect(collectNearbyOffers).toHaveBeenCalledWith(summoner, token);
		expect(offerSkillCheck).toHaveBeenCalledExactlyOnceWith(summoner, 'influence', 10, offer.name);
		expect(activate).toHaveBeenCalledWith(
			expect.objectContaining({ rollData: { summonerLevel: 9, checkTotal: 12 } }),
		);
		expect(setFlag).toHaveBeenCalledWith(SYSTEM_ID, 'nearbyOfferUses', { 'new:stomp': 1 });
		rule.useOnPlacement = false;
		await usePlacementAbilities(summoner, ['new']);
		expect(activate).toHaveBeenCalledTimes(1);
	});

	it('deals the summoning Songweaver level plus the taker check, even when an enemy takes it', async () => {
		vi.mocked(offerSkillCheck).mockResolvedValue({ kind: 'rolled', total: 11 });
		const songweaver = hero('Lyra', 9, ['stompy-token']);
		const enemy = { ...hero('Goblin', 4), setFlag };
		const stompy = hero('Stompy', 12);
		setWorldActors([enemy, stompy, songweaver]);

		await useNearbyOffer(enemy, OFFER_ID);

		expect(activate).toHaveBeenCalledWith({
			fastForward: true,
			rollData: { summonerLevel: 9, checkTotal: 11 },
			offerCheck: expect.objectContaining({
				actor: 'Goblin',
				skill: 'influence',
				dc: 10,
				total: 11,
				summonerLevel: 9,
				result: 'succeeded',
				instruction: 'Goblin chooses the direction.',
			}),
		});
		expect(setFlag).toHaveBeenCalledWith(SYSTEM_ID, 'nearbyOfferUses', { [OFFER_ID]: 1 });
	});

	it.each([
		{ total: 9, die: 9, result: 'failed', instruction: 'Move toward Ivy.' },
		{ total: 10, die: 10, result: 'succeeded', instruction: 'Ivy chooses the direction.' },
		{ total: 12, die: 1, result: 'failed', instruction: 'Move toward Ivy.' },
	])(
		'posts the check and keeps full damage with a $die on the die and total $total',
		async ({ total, die, result, instruction }) => {
			const roll = {
				total,
				terms: [{ faces: 20, results: [{ result: die, active: true }] }],
			} as never;
			vi.mocked(offerSkillCheck).mockResolvedValue({
				kind: 'rolled',
				total,
				roll,
				visibilityMode: 'blindroll',
			});
			setWorldActors([hero('Lyra', 7, ['stompy-token'])]);
			const taker = { ...hero('Ivy', 3), setFlag };
			await useNearbyOffer(taker, OFFER_ID);
			expect(offerSkillCheck).toHaveBeenCalledWith(taker, 'influence', 10, "Stompy's Stomp");
			expect(activate).toHaveBeenCalledWith({
				fastForward: true,
				rollData: { summonerLevel: 7, checkTotal: total },
				offerCheckRoll: roll,
				visibilityMode: 'blindroll',
				offerCheck: expect.objectContaining({ actor: 'Ivy', total, result, instruction }),
			});
		},
	);

	it('does not take the offer when the summoner cannot be found', async () => {
		vi.mocked(offerSkillCheck).mockResolvedValue({ kind: 'rolled', total: 11 });
		const enemy = { ...hero('Goblin', 4), setFlag };
		setWorldActors([enemy, hero('Stompy', 12)]);

		await useNearbyOffer(enemy, OFFER_ID);

		expect(activate).not.toHaveBeenCalled();
		expect(setFlag).not.toHaveBeenCalled();
		expect(ui.notifications?.error).toHaveBeenCalled();
	});

	it('leaves the offer available when the check dialog is closed', async () => {
		vi.mocked(offerSkillCheck).mockResolvedValue({ kind: 'cancelled' });
		const enemy = { ...hero('Goblin', 4), setFlag };

		await useNearbyOffer(enemy, OFFER_ID);

		expect(activate).not.toHaveBeenCalled();
		expect(setFlag).not.toHaveBeenCalled();
	});

	it('asks for the total the table judged when the taker cannot roll a skill', async () => {
		vi.mocked(offerSkillCheck).mockResolvedValue({ kind: 'unrolled' });
		const input = vi.fn(async () => ({ total: 16 }));
		(foundry.applications.api.DialogV2 as unknown as { input: typeof input }).input = input;
		const songweaver = hero('Lyra', 6, ['stompy-token']);
		const brute = { ...hero('Brute', 12), setFlag, rollSkillCheckToChat: undefined };
		setWorldActors([brute, songweaver]);

		await useNearbyOffer(brute, OFFER_ID);

		expect(input).toHaveBeenCalled();
		expect(activate).toHaveBeenCalledWith({
			fastForward: true,
			rollData: { summonerLevel: 6, checkTotal: 16 },
			offerCheck: expect.objectContaining({ actor: 'Brute', result: 'succeeded', total: 16 }),
		});
	});
});
