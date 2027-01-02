import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../companions/applyCompanionControl.js', () => ({
	grantCompanionControl: vi.fn(async () => undefined),
}));

vi.mock('../../../canvas/pickTokenSpot.js', () => ({
	default: vi.fn(async () => ({ x: 200, y: 300 })),
}));

vi.mock('../summonLifetime.js', () => ({
	startSummonLifetime: vi.fn(async () => null),
}));

import type { SummonDefinition, SummonRules } from '../summonRules.js';

const rules: SummonRules = {
	presence: 'token',
	broughtIn: null,
	statedEnd: '',
	controlInCombat: 'summoner',
	controlOutOfCombat: null,
	turnTiming: 'summonerTurn',
	commandCost: null,
	commandsPerTurn: null,
	actionsPerTurn: null,
	disposition: 'friendly',
	onSceneChange: null,
	whenUncommanded: null,
	maxActive: '',
	atCap: 'ask',
	endConditions: [],
};

const definition: SummonDefinition = {
	identifier: 'stompy',
	source: 'Stompy',
	sourceId: 'stompy-item',
	sourceImg: '',
	creatureUuid: 'Compendium.nimble.nimble-monsters.Actor.stompy',
	resolvedMax: null,
	rules,
};

interface WorldActor {
	id: string;
	uuid: string;
	delete: ReturnType<typeof vi.fn>;
	getTokenDocument: ReturnType<typeof vi.fn>;
}

const actors: WorldActor[] = [];
const steps: string[] = [];

async function loadSummon() {
	vi.resetModules();
	const control = await import('../../companions/applyCompanionControl.js');
	const spot = await import('../../../canvas/pickTokenSpot.js');
	const summon = await import('../summonCreature.js');
	return {
		grantCompanionControl: control.grantCompanionControl,
		pickTokenSpot: spot.default,
		summonCreature: summon.default,
		endSummon: summon.endSummon,
	};
}

function compendiumCreature() {
	return {
		uuid: definition.creatureUuid,
		prototypeToken: { width: 2, height: 2 },
		toObject: () => ({
			_id: 'compendium-stompy',
			folder: 'folder-1',
			name: 'Stompy',
			type: 'npc',
			prototypeToken: { width: 2, height: 2, actorLink: false },
		}),
		getTokenDocument: vi.fn(),
	};
}

function summoner() {
	let stored: unknown;
	return {
		id: 'hero-1',
		getFlag: () => stored,
		setFlag: async (_scope: string, _key: string, value: unknown) => {
			stored = value;
		},
	};
}

function installScene() {
	const tokens = new Map<string, { id: string }>();
	const scene = {
		id: 'scene-1',
		tokens: { get: (id: string) => tokens.get(id) },
		createEmbeddedDocuments: vi.fn(async (_type: string, data: object[]) => {
			const token = { id: `token-${tokens.size + 1}`, ...(data[0] as object) };
			tokens.set(token.id, token);
			steps.push('place-token');
			return [token];
		}),
		deleteEmbeddedDocuments: vi.fn(async (_type: string, ids: string[]) => {
			for (const id of ids) tokens.delete(id);
			steps.push('token');
		}),
	};
	(globalThis as unknown as { canvas: { scene: typeof scene } }).canvas = { scene };
	const gameRecord = game as unknown as {
		time: { worldTime: number };
		scenes: { get(id: string): typeof scene | null };
		actors: { get(id: string): WorldActor | null };
		combats: {
			contents: {
				combatants: { id: string; tokenId: string }[];
				deleteEmbeddedDocuments: ReturnType<typeof vi.fn>;
			}[];
		};
	};
	gameRecord.time = { worldTime: 50 };
	gameRecord.scenes = { get: (id) => (id === scene.id ? scene : null) };
	gameRecord.actors = { get: (id) => actors.find((actor) => actor.id === id) ?? null };
	gameRecord.combats = {
		contents: [
			{
				combatants: [{ id: 'combatant-1', tokenId: 'token-1' }],
				deleteEmbeddedDocuments: vi.fn(async () => {
					steps.push('initiative');
				}),
			},
		],
	};
	return { scene, combat: gameRecord.combats.contents[0] };
}

afterEach(() => {
	actors.length = 0;
	steps.length = 0;
	delete (Actor as { create?: unknown }).create;
});

describe('summonCreature', () => {
	it('creates a world actor for each token and grants that actor', async () => {
		const { summonCreature, endSummon, grantCompanionControl } = await loadSummon();
		const creature = compendiumCreature();
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async (uuid: string) => (uuid === definition.creatureUuid ? creature : null)),
		);
		(
			Actor as unknown as { create: (data: Record<string, unknown>) => Promise<WorldActor> }
		).create = vi.fn(async (data: Record<string, unknown>) => {
			const index = actors.length + 1;
			const actor: WorldActor = {
				id: `world-${index}`,
				uuid: `Actor.world-${index}`,
				delete: vi.fn(async () => {
					steps.push('actor');
				}),
				getTokenDocument: vi.fn(async (spot: Record<string, unknown>) => ({
					toObject: () => ({ ...spot, actorId: `world-${index}`, name: data.name }),
				})),
			};
			actors.push(actor);
			return actor;
		});
		const { scene, combat } = installScene();
		const hero = summoner();

		const cast = await summonCreature({
			summoner: hero,
			definition,
			sourceUuid: 'Item.stompy',
			sourceName: 'Stompy',
			count: 2,
		});

		expect(cast?.tokenIds).toEqual(['token-1', 'token-2']);
		expect(cast?.actorIds).toEqual(['world-1', 'world-2']);
		expect(creature.getTokenDocument).not.toHaveBeenCalled();
		expect(grantCompanionControl).toHaveBeenCalledTimes(2);
		expect(vi.mocked(grantCompanionControl).mock.calls.map((call) => call[0])).toEqual([
			'Actor.world-1',
			'Actor.world-2',
		]);

		const created = (Actor as unknown as { create: ReturnType<typeof vi.fn> }).create;
		const data = created.mock.calls[0][0] as {
			_id?: string;
			folder?: string;
			prototypeToken?: { actorLink?: boolean };
		};
		expect(data._id).toBeUndefined();
		expect(data.folder).toBeUndefined();
		expect(data.prototypeToken?.actorLink).toBe(true);
		expect(actors[0].getTokenDocument).toHaveBeenCalledWith(
			expect.objectContaining({ x: 200, y: 300, actorLink: true, disposition: 1 }),
		);

		await endSummon(hero, cast?.id ?? '');

		expect(steps).toEqual(['place-token', 'place-token', 'initiative', 'token', 'actor', 'actor']);
		expect(combat.deleteEmbeddedDocuments).toHaveBeenCalledWith('Combatant', ['combatant-1']);
		expect(scene.deleteEmbeddedDocuments).toHaveBeenCalledWith('Token', ['token-1', 'token-2']);
		expect(hero.getFlag()).toEqual([]);
	});

	it('places nothing when the creature cannot be copied into the world', async () => {
		const { summonCreature } = await loadSummon();
		const creature = compendiumCreature();
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => creature),
		);
		(Actor as unknown as { create: () => Promise<null> }).create = vi.fn(async () => null);
		const { scene } = installScene();

		const cast = await summonCreature({
			summoner: summoner(),
			definition,
			sourceUuid: 'Item.stompy',
			sourceName: 'Stompy',
			count: 1,
		});

		expect(cast).toBeNull();
		expect(scene.createEmbeddedDocuments).not.toHaveBeenCalled();
		expect(ui.notifications.warn).toHaveBeenCalled();
	});

	it('creates no actor when the player gives up the square', async () => {
		const { summonCreature, pickTokenSpot } = await loadSummon();
		vi.mocked(pickTokenSpot).mockResolvedValueOnce(null);
		const creature = compendiumCreature();
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => creature),
		);
		const create = vi.fn();
		(Actor as unknown as { create: typeof create }).create = create;
		installScene();

		const cast = await summonCreature({
			summoner: summoner(),
			definition,
			sourceUuid: 'Item.stompy',
			sourceName: 'Stompy',
			count: 1,
		});

		expect(cast).toBeNull();
		expect(create).not.toHaveBeenCalled();
	});

	it('records a friend that is not placed without creating an actor', async () => {
		const { summonCreature } = await loadSummon();
		const create = vi.fn();
		(Actor as unknown as { create: typeof create }).create = create;
		installScene();

		const cast = await summonCreature({
			summoner: summoner(),
			definition: {
				...definition,
				creatureUuid: '',
				rules: { ...rules, presence: 'none', broughtIn: 'rest' },
			},
			sourceUuid: 'Item.gran-gran',
			sourceName: 'Gran Gran',
			count: 1,
		});

		expect(cast?.tokenIds).toEqual([]);
		expect(cast?.actorIds).toEqual([]);
		expect(cast?.count).toBe(1);
		expect(create).not.toHaveBeenCalled();
	});

	it('ends the earlier cast of a feature that lasts until it is used again', async () => {
		const { summonCreature } = await loadSummon();
		installScene();
		(globalThis as unknown as { fromUuid: unknown }).fromUuid = async () => null;
		const old = {
			id: 'old-spirit',
			summonIdentifier: 'spirit',
			sourceUuid: 'Item.spirit',
			sourceName: 'Lifebinding Spirit',
			creatureUuid: '',
			presence: 'anchored' as const,
			count: 1,
			sceneId: 'scene-1',
			tokenIds: [],
			actorIds: [],
			lifetimeEffectId: null,
			castAt: 1,
		};
		const shadow = { ...old, id: 'shadow', summonIdentifier: 'shadow' };
		let stored: unknown = [old, shadow];
		const holder = {
			id: 'hero-1',
			getFlag: () => stored,
			setFlag: async (_scope: string, _key: string, value: unknown) => {
				stored = value;
			},
		};
		const untilUsedAgain = {
			kind: 'event' as const,
			boundary: null,
			clock: null,
			span: null,
			value: null,
			units: null,
			who: 'holder' as const,
			event: 'useAgain' as const,
			effectName: '',
		};

		const cast = await summonCreature({
			summoner: holder,
			definition: {
				...definition,
				identifier: 'spirit',
				creatureUuid: '',
				rules: { ...rules, presence: 'anchored', endConditions: [untilUsedAgain as never] },
			},
			sourceUuid: 'Item.spirit',
			sourceName: 'Lifebinding Spirit',
			count: 1,
		});

		expect((stored as { id: string }[]).map((entry) => entry.id)).toEqual(['shadow', cast?.id]);
	});
});
