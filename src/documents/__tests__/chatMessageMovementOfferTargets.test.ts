import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import type { MovementOffer } from '#types/movement.js';
import { type InlineUseFixture, inlineUseFixture } from '../../../tests/fixtures/inlineUse.js';
import { inlineUseOfClass } from '../../../tests/fixtures/nimbleInlineUse.js';
import { NimbleChatMessage } from '../chatMessage.js';

type MockedMessage = NimbleChatMessage & { update: ReturnType<typeof vi.fn> };
type WrittenSystem = { targets: string[]; movementOffers: MovementOffer[] };

const RollGlobal = Roll as unknown as {
	replaceFormulaData?: (formula: string, data: Record<string, unknown>) => string;
	safeEval?: (expression: string) => number;
};
const originalRoll = { replace: RollGlobal.replaceFormulaData, safeEval: RollGlobal.safeEval };
const globals = globalThis as unknown as { game: { user?: unknown } };
const originalUser = globals.game.user;

const HERO = 'Scene.s.Token.hero';
const GOBLIN = 'Scene.s.Token.gob';
const OGRE = 'Scene.s.Token.ogre';

function makeActor(walk: number) {
	return {
		getRollData: () => ({}),
		system: { attributes: { movement: { walk }, sizeCategory: 'medium' } },
	};
}

const tokenDocuments: Record<string, { name: string; actor: ReturnType<typeof makeActor> }> = {
	[HERO]: { name: 'Hero', actor: makeActor(6) },
	[GOBLIN]: { name: 'Goblin', actor: makeActor(4) },
	[OGRE]: { name: 'Ogre', actor: makeActor(8) },
};

function canvasToken(uuid: string) {
	return { document: { uuid } };
}

function pushNode() {
	return {
		id: 'n1',
		type: 'move',
		kind: 'forced',
		recipient: 'targets',
		distance: '2',
		distanceBySize: {},
		ignoreDifficultTerrain: false,
		direction: 'away',
		parentContext: null,
		parentNode: null,
	};
}

function offerTo(tokenUuid: string, over: Partial<MovementOffer> = {}): MovementOffer {
	return {
		id: `n1.${tokenUuid.split('.').at(-1)}`,
		nodeId: 'n1',
		tokenUuid,
		name: tokenDocuments[tokenUuid].name,
		kind: 'forced',
		spaces: 2,
		ignoreDifficultTerrain: true,
		state: 'open',
		usedBy: null,
		movedSpaces: null,
		stopped: false,
		conditional: false,
		...over,
	} as MovementOffer;
}

function createCard(
	targets: string[],
	movementOffers: MovementOffer[],
	effects: unknown[] = [pushNode()],
	flags: Record<string, unknown> = {},
): MockedMessage {
	const message = new NimbleChatMessage({
		type: 'feature',
		speaker: { scene: 's', token: 'hero', actor: 'hero-actor' },
		flags,
		system: { targets, movementOffers, activation: { effects } },
	} as unknown as ChatMessage.CreateData) as MockedMessage;
	message.update = vi.fn().mockResolvedValue(undefined);
	return message;
}

function written(message: MockedMessage): WrittenSystem {
	expect(message.update).toHaveBeenCalledOnce();
	return (message.update.mock.calls[0][0] as { system: WrittenSystem }).system;
}

function offerIds(system: WrittenSystem): string[] {
	return system.movementOffers.map((offer) => offer.id);
}

beforeAll(() => {
	RollGlobal.replaceFormulaData = (formula, data) => formula.replace('@speed', String(data.speed));
	RollGlobal.safeEval = (expression) => Number(expression);
});

afterAll(() => {
	RollGlobal.replaceFormulaData = originalRoll.replace;
	RollGlobal.safeEval = originalRoll.safeEval;
});

beforeEach(() => {
	vi.stubGlobal('fromUuidSync', (uuid: string) => tokenDocuments[uuid] ?? null);
});

afterEach(() => {
	vi.unstubAllGlobals();
	globals.game.user = originalUser;
});

describe('adding a target to a card with a move node', () => {
	it('makes a Movement Offer for a selected token', async () => {
		vi.stubGlobal('canvas', { tokens: { controlled: [canvasToken(OGRE)] } });
		const message = createCard([GOBLIN], [offerTo(GOBLIN)]);

		await message.addSelectedTokensAsTargets();

		const system = written(message);
		expect(system.targets).toEqual([GOBLIN, OGRE]);
		expect(system.movementOffers).toEqual([offerTo(GOBLIN), offerTo(OGRE)]);
	});

	it('makes a Movement Offer for a targeted token', async () => {
		globals.game.user = { targets: new Set([canvasToken(OGRE)]) };
		const message = createCard([GOBLIN], [offerTo(GOBLIN)]);

		await message.addTargetedTokensAsTargets();

		expect(offerIds(written(message))).toEqual(['n1.gob', 'n1.ogre']);
	});

	it('makes a Movement Offer for a token inside a placed region', async () => {
		const inRegion = {
			document: { uuid: OGRE, hidden: false, elevation: 0 },
			center: { x: 0, y: 0 },
		};
		vi.stubGlobal('canvas', { tokens: { placeables: [inRegion] } });
		const message = createCard([GOBLIN], [offerTo(GOBLIN)]);

		await message.addTokensInRegionAsTargets({ testPoint: () => true } as never);

		expect(offerIds(written(message))).toEqual(['n1.gob', 'n1.ogre']);
	});

	it('keeps the settled record of a creature that was already a target', async () => {
		vi.stubGlobal('canvas', { tokens: { controlled: [canvasToken(OGRE)] } });
		const taken = offerTo(GOBLIN, { state: 'taken', movedSpaces: 1, usedBy: 'gm' });
		const message = createCard([GOBLIN], [taken]);

		await message.addSelectedTokensAsTargets();

		expect(written(message).movementOffers).toEqual([taken, offerTo(OGRE)]);
	});

	it('makes no second offer for a creature that is already a target', async () => {
		vi.stubGlobal('canvas', { tokens: { controlled: [canvasToken(GOBLIN)] } });
		const message = createCard([GOBLIN], [offerTo(GOBLIN)]);

		await message.addSelectedTokensAsTargets();

		const system = written(message);
		expect(system.targets).toEqual([GOBLIN]);
		expect(offerIds(system)).toEqual(['n1.gob']);
	});

	it('keeps the offers of a move whose Apply Effect step applied', async () => {
		vi.stubGlobal('canvas', { tokens: { controlled: [canvasToken(OGRE)] } });
		const giver = { id: 'fx', type: 'applyEffect', effectId: 'e1', moveNodeId: 'n1' };
		const applied = { [SYSTEM_ID]: { appliedEffects: { fx: [{ effectUuid: 'x' }] } } };
		const message = createCard([GOBLIN], [offerTo(GOBLIN)], [giver, pushNode()], applied);

		await message.addSelectedTokensAsTargets();

		expect(offerIds(written(message))).toEqual(['n1.gob', 'n1.ogre']);
	});

	it('makes no offer on a card with no move node', async () => {
		vi.stubGlobal('canvas', { tokens: { controlled: [canvasToken(OGRE)] } });
		const message = createCard([GOBLIN], [], []);

		await message.addSelectedTokensAsTargets();

		const system = written(message);
		expect(system.targets).toEqual([GOBLIN, OGRE]);
		expect(system.movementOffers).toEqual([]);
	});
});

describe('removing a target from a card with a move node', () => {
	it('withdraws an offer that the creature did not use', async () => {
		const message = createCard([GOBLIN, OGRE], [offerTo(GOBLIN), offerTo(OGRE)]);

		await message.removeTarget(OGRE);

		const system = written(message);
		expect(system.targets).toEqual([GOBLIN]);
		expect(system.movementOffers).toEqual([offerTo(GOBLIN)]);
	});

	it('withdraws an untracked offer', async () => {
		const message = createCard([GOBLIN], [offerTo(GOBLIN, { state: 'untracked' })]);

		await message.removeTarget(GOBLIN);

		expect(written(message).movementOffers).toEqual([]);
	});

	it.each(['taken', 'unused', 'lapsed'] as const)(
		'keeps a record that is already %s',
		async (state) => {
			const settled = offerTo(OGRE, { state, usedBy: 'gm' });
			const message = createCard([GOBLIN, OGRE], [offerTo(GOBLIN), settled]);

			await message.removeTarget(OGRE);

			const system = written(message);
			expect(system.targets).toEqual([GOBLIN]);
			expect(system.movementOffers).toEqual([offerTo(GOBLIN), settled]);
		},
	);

	it('keeps the offers of the other targets when the uuid is not a target', async () => {
		const message = createCard([GOBLIN], [offerTo(GOBLIN)]);

		await message.removeTarget(OGRE);

		expect(written(message).movementOffers).toEqual([offerTo(GOBLIN)]);
	});
});

describe('offers of the Events lines of a card', () => {
	type Lifecycle = { _preUpdate?: unknown; _preCreate?: unknown };
	const base = Object.getPrototypeOf(NimbleChatMessage.prototype) as Lifecycle;
	const saved = { _preUpdate: base._preUpdate, _preCreate: base._preCreate };
	const lineOffer = offerTo(HERO, { id: 'line.hero', nodeId: 'line' });
	const line = {
		id: 'movementOffer.line',
		kind: 'movementOffer',
		text: { key: 'x' },
		action: { kind: 'movementOffer', node: { ...pushNode(), id: 'line' }, offers: [lineOffer] },
		at: 1,
	};

	beforeAll(() => {
		base._preUpdate = async () => true;
		base._preCreate = async () => true;
	});

	afterAll(() => {
		base._preUpdate = saved._preUpdate;
		base._preCreate = saved._preCreate;
	});

	function preUpdate(message: MockedMessage, changes: Record<string, unknown>) {
		return (
			message as unknown as { _preUpdate(c: object, o: object, u: object): Promise<unknown> }
		)._preUpdate(changes, {}, {});
	}

	it('go on the card with the line, so the tokens carry them', async () => {
		const message = createCard([GOBLIN], [offerTo(GOBLIN)]);
		const changes: Record<string, any> = { flags: { [SYSTEM_ID]: { events: [line] } } };
		await preUpdate(message, changes);
		expect(changes.system.movementOffers.map((each: MovementOffer) => each.id)).toEqual([
			'n1.gob',
			'line.hero',
		]);
	});

	it('are not dropped by a later write of the offers', async () => {
		const message = createCard([GOBLIN], [offerTo(GOBLIN), lineOffer]);
		(message as unknown as { flags: object }).flags = { [SYSTEM_ID]: { events: [line] } };
		const changes: Record<string, any> = {
			system: { movementOffers: [offerTo(GOBLIN, { state: 'lapsed' })] },
		};
		await preUpdate(message, changes);
		expect(changes.system.movementOffers.map((each: MovementOffer) => each.id)).toEqual([
			'n1.gob',
			'line.hero',
		]);
	});

	it('leave an update with no line alone', async () => {
		const message = createCard([GOBLIN], [offerTo(GOBLIN)]);
		const changes: Record<string, any> = { system: { targets: [GOBLIN] } };
		await preUpdate(message, changes);
		expect(changes.system.movementOffers).toBeUndefined();
	});
});

describe('on an Inline Use', () => {
	let fixture: InlineUseFixture | undefined;

	afterEach(() => fixture?.restore());

	function inlineCard(targets: string[], movementOffers: MovementOffer[]): NimbleChatMessage {
		fixture = inlineUseFixture({
			type: 'feature',
			speaker: { scene: 's', token: 'hero', actor: 'hero-actor' },
			system: { targets, movementOffers, activation: { effects: [pushNode()] } },
		});
		return inlineUseOfClass<NimbleChatMessage>(fixture, NimbleChatMessage);
	}

	const stored = () => fixture?.stored().system as WrittenSystem;

	it('adds a selected token to the targets of the use, on its host card', async () => {
		vi.stubGlobal('canvas', { tokens: { controlled: [canvasToken(OGRE)] } });
		const use = inlineCard([GOBLIN], [offerTo(GOBLIN)]);

		await use.addSelectedTokensAsTargets();

		expect(stored().targets).toEqual([GOBLIN, OGRE]);
		expect(stored().movementOffers).toEqual([offerTo(GOBLIN), offerTo(OGRE)]);
	});

	it('removes a target from the use, on its host card', async () => {
		const use = inlineCard([GOBLIN, OGRE], [offerTo(GOBLIN), offerTo(OGRE)]);

		await use.removeTarget(OGRE);

		expect(stored().targets).toEqual([GOBLIN]);
		expect(stored().movementOffers).toEqual([offerTo(GOBLIN)]);
	});

	it('adds the tokens inside a placed region to the targets of the use', async () => {
		const inRegion = {
			document: { uuid: OGRE, hidden: false, elevation: 0 },
			center: { x: 0, y: 0 },
		};
		vi.stubGlobal('canvas', { tokens: { placeables: [inRegion] } });
		const use = inlineCard([GOBLIN], [offerTo(GOBLIN)]);

		await use.addTokensInRegionAsTargets({ testPoint: () => true } as never);

		expect(stored().targets).toEqual([GOBLIN, OGRE]);
	});
});
