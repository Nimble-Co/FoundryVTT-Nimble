import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import type { EffectNode } from '#types/effectTree.js';
import type { MovementOffer } from '#types/movement.js';
import { saveRunsOf } from '#utils/rolls/saveRuns.js';
import { followSaveRun } from '../saveRunsOnSave.js';

const GOB = 'Scene.s.Token.gob';
const OGRE = 'Scene.s.Token.ogre';

const pull = {
	id: 'pull',
	type: 'move',
	kind: 'forced',
	recipient: 'savers',
	distance: '4',
	distanceBySize: {},
	ignoreDifficultTerrain: false,
	direction: 'toward',
	parentContext: 'failedSave',
	parentNode: 'save1',
};

const saveStep = (over: object = {}) =>
	({
		id: 'save1',
		type: 'savingThrow',
		savingThrowType: 'will',
		repeat: true,
		parentContext: null,
		parentNode: null,
		on: { failedSave: [pull] },
		...over,
	}) as unknown as EffectNode;

const actorOf = (name: string) => ({
	uuid: `Actor.${name}`,
	name,
	getRollData: () => ({}),
	system: { attributes: { movement: { walk: 6 }, sizeCategory: 'medium' } },
});
const tokens: Record<string, { name: string; actor: ReturnType<typeof actorOf> }> = {
	[GOB]: { name: 'Goblin', actor: actorOf('gob') },
	[OGRE]: { name: 'Ogre', actor: actorOf('ogre') },
	'Scene.s.Token.hero': { name: 'Hero', actor: actorOf('hero') },
};

interface Card {
	id: string;
	speaker?: object;
	system: Record<string, unknown>;
	flags: Record<string, Record<string, unknown>>;
	update: ReturnType<typeof vi.fn>;
}

let host: Card;
let saveCards: Map<string, Card>;

function cardWith(
	id: string,
	system: Record<string, unknown>,
	flags: Record<string, unknown> = {},
) {
	const card: Card = {
		id,
		speaker: { scene: 's', token: 'hero', actor: 'hero' },
		system,
		flags: { [SYSTEM_ID]: flags },
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				foundry.utils.setProperty(card, path, value);
			}
		}),
	};
	return card;
}

function useHost(step: EffectNode, offers: MovementOffer[] = []) {
	host = cardWith('card1', {
		targets: [GOB, OGRE],
		activation: { effects: [step] },
		movementOffers: offers,
	});
}

/** A save from the card's save step, by the creature of `tokenUuid`. */
function saved(messageId: string, tokenUuid: string, outcome: 'pass' | 'fail' | 'unknown') {
	if (!saveCards.has(messageId)) {
		saveCards.set(
			messageId,
			cardWith(
				messageId,
				{ tokenUuid: null },
				{ askedBy: { cardId: 'card1', nodeId: 'save1', tokenUuid } },
			),
		);
	}
	return followSaveRun({
		actor: tokens[tokenUuid].actor as never,
		saveType: 'will',
		outcome,
		messageId,
	});
}

const results = (tokenUuid: string) =>
	saveRunsOf(host as never, 'save1')
		.find((run) => run.tokenUuid === tokenUuid)
		?.results.map(({ outcome }) => outcome) ?? [];
const moves = () =>
	(host.system.movementOffers as MovementOffer[]).map(({ id, name, state }) => [id, name, state]);

beforeEach(() => {
	saveCards = new Map();
	useHost(saveStep());
	(game as unknown as { messages: object }).messages = {
		get: (id: string) => (id === 'card1' ? host : saveCards.get(id)),
	};
	vi.stubGlobal(
		'fromUuidSync',
		vi.fn((uuid: string) => tokens[uuid] ?? null),
	);
	vi.stubGlobal('Roll', {
		replaceFormulaData: (formula: string) => formula,
		safeEval: (formula: string) => Number(formula),
	});
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('a save step that repeats', () => {
	it('lists the results of each creature, and pulls only the creature that failed', async () => {
		await saved('s1', GOB, 'pass');
		await saved('s2', OGRE, 'fail');
		await saved('s3', OGRE, 'fail');
		await saved('s4', OGRE, 'pass');

		expect(results(GOB)).toEqual(['pass']);
		expect(results(OGRE)).toEqual(['fail', 'fail', 'pass']);
		expect(moves()).toEqual([
			['pull.ogre.s2', 'Ogre', 'open'],
			['pull.ogre.s3', 'Ogre', 'open'],
		]);
	});

	it('changes a result in its place, and takes back its move that was not made', async () => {
		await saved('s1', OGRE, 'fail');
		await saved('s1', OGRE, 'pass');

		expect(results(OGRE)).toEqual(['pass']);
		expect(moves()).toEqual([]);
	});

	it('keeps a move that was already made when its result changes', async () => {
		await saved('s1', OGRE, 'fail');
		(host.system.movementOffers as MovementOffer[])[0].state = 'taken';
		await saved('s1', OGRE, 'pass');

		expect(moves()).toEqual([['pull.ogre.s1', 'Ogre', 'taken']]);
	});

	it('reads the creature from the save card when the card did not say which token asked', async () => {
		saveCards.set(
			's1',
			cardWith('s1', { tokenUuid: GOB }, { askedBy: { cardId: 'card1', nodeId: 'save1' } }),
		);
		await followSaveRun({
			actor: tokens[GOB].actor as never,
			saveType: 'will',
			outcome: 'fail',
			messageId: 's1',
		});

		expect(results(GOB)).toEqual(['fail']);
		expect(moves()).toEqual([['pull.gob.s1', 'Goblin', 'open']]);
	});
	it('counts no new save once the run is over: after a success, or after a stop', async () => {
		await saved('s1', OGRE, 'fail');
		await saved('s2', OGRE, 'pass');
		await saved('s3', OGRE, 'fail');
		expect(results(OGRE)).toEqual(['fail', 'pass']);

		await saved('s4', GOB, 'fail');
		foundry.utils.setProperty(host, `flags.${SYSTEM_ID}.saveRuns.save1.gob.stopped`, true);
		await saved('s5', GOB, 'fail');
		expect(results(GOB)).toEqual(['fail']);
		expect(moves()).toEqual([
			['pull.ogre.s1', 'Ogre', 'open'],
			['pull.gob.s4', 'Goblin', 'open'],
		]);
	});

	it('still follows a change to a result that the run has, after it is over', async () => {
		await saved('s1', OGRE, 'fail');
		await saved('s2', OGRE, 'pass');
		await saved('s1', OGRE, 'pass');

		expect(results(OGRE)).toEqual(['pass', 'pass']);
		expect(moves()).toEqual([]);
	});
});

describe('a save step that does not repeat', () => {
	it('lists no results, and still pulls each creature that fails', async () => {
		useHost(saveStep({ repeat: false }));
		await saved('s1', OGRE, 'fail');

		expect(saveRunsOf(host as never, 'save1')).toEqual([]);
		expect(moves()).toEqual([['pull.ogre.s1', 'Ogre', 'open']]);
	});

	it('writes nothing for a step with no repeat and no move for each creature that fails', async () => {
		useHost(saveStep({ repeat: false, on: {} }));
		await saved('s1', OGRE, 'fail');

		expect(host.update).not.toHaveBeenCalled();
	});
});

describe('a save step on an Inline Use', () => {
	it('follows the result on the use, in the flags of its host card', async () => {
		const { inlineUseFixture } = await import('../../../tests/fixtures/inlineUse.js');
		const fixture = inlineUseFixture({
			type: 'spell',
			speaker: { scene: 's', token: 'hero', actor: 'hero' },
			system: { targets: [GOB, OGRE], activation: { effects: [saveStep()] }, movementOffers: [] },
		});
		try {
			const messages = game.messages as unknown as { get(id: string): unknown };
			const hostOf = messages.get.bind(messages);
			messages.get = (id: string) => saveCards.get(id) ?? hostOf(id);
			saveCards.set(
				's1',
				cardWith(
					's1',
					{ tokenUuid: null },
					{ askedBy: { cardId: fixture.use.id, nodeId: 'save1', tokenUuid: OGRE } },
				),
			);

			await followSaveRun({
				actor: tokens[OGRE].actor as never,
				saveType: 'will',
				outcome: 'fail',
				messageId: 's1',
			});

			const stored = fixture.stored();
			expect(saveRunsOf(stored as never, 'save1').map(({ results }) => results.length)).toEqual([
				1,
			]);
			expect((stored.system.movementOffers as MovementOffer[]).map(({ id }) => id)).toEqual([
				'pull.ogre.s1',
			]);
		} finally {
			fixture.restore();
		}
	});
});
