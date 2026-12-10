import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';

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
import useNearbyOffer from '../useNearbyOffer.js';

const OFFER_ID = 'stompy-token:Item.stomp';

function setWorldActors(actors: unknown) {
	(globalThis as unknown as { game: { actors: unknown } }).game.actors = actors;
}

const offer = {
	offerId: OFFER_ID,
	itemUuid: 'Item.stomp',
	checkSkill: 'influence',
	checkDc: 10,
	sourceName: 'Stompy',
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
		});
		expect(setFlag).toHaveBeenCalledWith(SYSTEM_ID, 'nearbyOfferUses', { [OFFER_ID]: 1 });
	});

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
		});
	});
});
