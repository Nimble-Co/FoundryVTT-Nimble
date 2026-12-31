import { describe, expect, it } from 'vitest';
import { isDistractedByAdjacency, type SceneToken } from '../isDistractedByAdjacency.js';

const { FRIENDLY, HOSTILE, NEUTRAL, SECRET } = CONST.TOKEN_DISPOSITIONS;
const SIZE = 100;

interface TokenOptions {
	disposition?: number;
	hidden?: boolean;
	statuses?: string[];
	isDefeated?: boolean;
	actorUuid?: string;
}

function makeScene() {
	const scene = {
		grid: {
			isGridless: false,
			isSquare: true,
			size: SIZE,
			distance: 1,
			measurePath: ([a, b]: { i: number; j: number }[]) => ({
				distance: Math.max(Math.abs(a.i - b.i), Math.abs(a.j - b.j)),
			}),
		},
		tokens: [] as SceneToken[],
	};
	return (id: string, column: number, options: TokenOptions = {}) => {
		const token = {
			id,
			x: column * SIZE,
			y: 0,
			width: 1,
			height: 1,
			_source: { x: column * SIZE, y: 0, width: 1, height: 1 },
			disposition: options.disposition ?? FRIENDLY,
			hidden: options.hidden ?? false,
			actor: {
				uuid: options.actorUuid ?? `Actor.${id}`,
				statuses: new Set(options.statuses ?? []),
			},
			combatant: { isDefeated: options.isDefeated ?? false },
			parent: scene,
			getOccupiedGridSpaceOffsets: (position: { x: number; y: number }) => [
				{ i: Math.round(position.y / SIZE), j: Math.round(position.x / SIZE) },
			],
		};
		scene.tokens.push(token);
		return token;
	};
}

/** The Cheat far away, a goblin at column 5, and one more token. */
function distracted(column: number, options: TokenOptions = {}): boolean {
	const add = makeScene();
	const cheat = add('cheat', 0);
	const goblin = add('goblin', 5, { disposition: HOSTILE });
	add('other', column, options);
	return isDistractedByAdjacency(cheat, goblin);
}

describe('isDistractedByAdjacency', () => {
	it('is true with an ally of the owner next to the creature', () => {
		expect(distracted(6)).toBe(true);
	});

	it('is false with the ally farther away', () => {
		expect(distracted(7)).toBe(false);
	});

	it.each([
		['neutral', NEUTRAL],
		['secret', SECRET],
		['hostile', HOSTILE],
	])('does not count a %s token', (_name, disposition) => {
		expect(distracted(6, { disposition })).toBe(false);
	});

	it.each([
		['hidden', { hidden: true }],
		['dead', { statuses: ['dead'] }],
		['defeated', { isDefeated: true }],
	])('does not count a %s ally', (_name, options) => {
		expect(distracted(6, options)).toBe(false);
	});

	it('does not count another token of the creature itself', () => {
		const add = makeScene();
		const cheat = add('cheat', 0);
		const charmed = add('charmed', 5);
		add('charmed-2', 6, { actorUuid: 'Actor.charmed' });

		expect(isDistractedByAdjacency(cheat, charmed)).toBe(false);
	});

	it('does not count the owner, or another token of the owner', () => {
		const add = makeScene();
		const cheat = add('cheat', 4);
		const goblin = add('goblin', 5, { disposition: HOSTILE });
		add('cheat-2', 6, { actorUuid: 'Actor.cheat' });

		expect(isDistractedByAdjacency(cheat, goblin)).toBe(false);
	});

	it('is relative to the owner: two heroes side by side are not Distracted for a goblin', () => {
		const add = makeScene();
		const goblin = add('goblin', 0, { disposition: HOSTILE });
		const fighter = add('fighter', 5);
		add('cleric', 6);

		expect(isDistractedByAdjacency(goblin, fighter)).toBe(false);
	});

	it('measures an ally in motion from where it stops', () => {
		const add = makeScene();
		const cheat = add('cheat', 0);
		const goblin = add('goblin', 5, { disposition: HOSTILE });
		const fighter = add('fighter', 9);
		fighter._source.x = 6 * SIZE;

		expect(isDistractedByAdjacency(cheat, goblin)).toBe(true);
	});
});
