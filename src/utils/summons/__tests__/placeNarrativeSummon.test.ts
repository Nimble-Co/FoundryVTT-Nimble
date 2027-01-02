import { beforeEach, describe, expect, it, vi } from 'vitest';

const { grantCompanionControl, pickTokenSpot } = vi.hoisted(() => ({
	grantCompanionControl: vi.fn(async () => undefined),
	pickTokenSpot: vi.fn(async () => ({ x: 100, y: 200 })),
}));

vi.mock('../../companions/applyCompanionControl.js', () => ({
	grantCompanionControl,
}));

vi.mock('../../../canvas/pickTokenSpot.js', () => ({
	default: pickTokenSpot,
}));

import placeNarrativeSummon from '../placeNarrativeSummon.js';

function summoner(presence: 'optional' | 'none') {
	let stored: unknown[] = [
		{
			id: 'cast-1',
			summonIdentifier: 'linos',
			sourceUuid: 'Item.linos',
			sourceName: 'Linos',
			creatureUuid: '',
			presence,
			count: 1,
			sceneId: 'scene-1',
			tokenIds: [],
			actorIds: [],
			lifetimeEffectId: null,
			castAt: 1,
		},
	];
	return {
		id: 'hero-1',
		getFlag: () => stored,
		setFlag: async (_scope: string, _key: string, value: unknown[]) => {
			stored = value;
		},
		stored: () => stored,
	};
}

describe('placeNarrativeSummon', () => {
	beforeEach(() => {
		grantCompanionControl.mockClear();
		pickTokenSpot.mockClear();
	});

	it('creates an actor from the feature and puts its token where the player points', async () => {
		const created = {
			id: 'world-1',
			uuid: 'Actor.world-1',
			delete: vi.fn(),
			getTokenDocument: vi.fn(async (spot: Record<string, unknown>) => ({
				toObject: () => ({ ...spot, name: 'Linos' }),
			})),
		};
		const actorCreate = Actor as unknown as {
			create: (data: Record<string, unknown>) => Promise<typeof created>;
		};
		actorCreate.create = vi.fn(async () => created);
		vi.stubGlobal('fromUuidSync', () => ({
			name: 'Linos, the Everfriendly',
			img: 'icons/linos.webp',
		}));
		const scene = {
			id: 'scene-1',
			createEmbeddedDocuments: vi.fn(async () => [{ id: 'token-1' }]),
		};
		(globalThis as unknown as { canvas: { scene: typeof scene } }).canvas = { scene };

		const hero = summoner('optional');
		await placeNarrativeSummon(hero, 'cast-1');

		expect(Actor.create).toHaveBeenCalledWith(
			expect.objectContaining({ name: 'Linos, the Everfriendly', type: 'npc' }),
		);
		expect(pickTokenSpot).toHaveBeenCalledWith(1, 1);
		expect(grantCompanionControl).toHaveBeenCalledWith('Actor.world-1', 'hero-1');
		expect(hero.stored()[0]).toMatchObject({ tokenIds: ['token-1'], actorIds: ['world-1'] });
	});

	it('leaves a friend the feature says is not placed', async () => {
		const create = vi.fn();
		(Actor as unknown as { create: typeof create }).create = create;

		await placeNarrativeSummon(summoner('none'), 'cast-1');

		expect(create).not.toHaveBeenCalled();
	});
});
