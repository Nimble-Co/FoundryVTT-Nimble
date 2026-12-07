import { describe, expect, it } from 'vitest';
import type { GridOffset } from '#types/movement.js';
import { type OutlineGrid, teleportOutline } from '../teleportOutline.js';

const SIZE = 100;

/** A square grid where a diagonal counts as 1 space, as Nimble counts it. */
const square: OutlineGrid = {
	isGridless: false,
	size: SIZE,
	distance: 1,
	getOffset: ({ x, y }) => ({ i: Math.floor(y / SIZE), j: Math.floor(x / SIZE) }),
	getCenterPoint: ({ i, j }) => ({ x: (j + 0.5) * SIZE, y: (i + 0.5) * SIZE }),
	getVertices: ({ i, j }) => [
		{ x: j * SIZE, y: i * SIZE },
		{ x: (j + 1) * SIZE, y: i * SIZE },
		{ x: (j + 1) * SIZE, y: (i + 1) * SIZE },
		{ x: j * SIZE, y: (i + 1) * SIZE },
	],
	measurePath: ([a, b]) => {
		const from = a as GridOffset;
		const to = b as GridOffset;
		return { distance: Math.max(Math.abs(from.i - to.i), Math.abs(from.j - to.j)) };
	},
};

const gridless: OutlineGrid = { ...square, isGridless: true };

/** The spaces of a token whose top-left space is (i, j). */
function footprint(i: number, j: number, size = 1): GridOffset[] {
	const spaces: GridOffset[] = [];
	for (let di = 0; di < size; di++)
		for (let dj = 0; dj < size; dj++) spaces.push({ i: i + di, j: j + dj });
	return spaces;
}

function token(i: number, j: number, size = 1) {
	return { x: j * SIZE, y: i * SIZE, width: size, height: size, spaces: footprint(i, j, size) };
}

const keys = (spaces: GridOffset[]) => new Set(spaces.map(({ i, j }) => `${i},${j}`));

function spacesOf(outline: ReturnType<typeof teleportOutline>): GridOffset[] {
	if (outline.kind !== 'spaces') throw new Error('expected spaces');
	return outline.spaces;
}

describe('teleportOutline', () => {
	it('covers every space within the range around a token of one space', () => {
		const spaces = spacesOf(teleportOutline({ grid: square, token: token(10, 10), range: 1 }));
		expect(keys(spaces)).toEqual(keys(footprint(9, 9, 3)));
	});

	it('covers 624 spaces and the token for a range of 12', () => {
		const spaces = spacesOf(teleportOutline({ grid: square, token: token(20, 20), range: 12 }));
		expect(spaces).toHaveLength(625);
	});

	it('covers every space that a larger token can stand on in range', () => {
		const spaces = spacesOf(teleportOutline({ grid: square, token: token(10, 10, 2), range: 1 }));
		expect(keys(spaces)).toEqual(keys(footprint(9, 9, 4)));
	});

	it('leaves out the spaces that the creature cannot see', () => {
		const behindWall = (point: { x: number }) => point.x < 12 * SIZE;
		const spaces = spacesOf(
			teleportOutline({ grid: square, token: token(10, 10), range: 2, canSee: behindWall }),
		);
		expect(spaces.every(({ j }) => j < 12)).toBe(true);
		expect(keys(spaces)).toContain('10,11');
		expect(keys(spaces)).not.toContain('10,12');
	});

	it('draws only the border of the spaces, not the lines between them', () => {
		const outline = teleportOutline({ grid: square, token: token(10, 10), range: 1 });
		if (outline.kind !== 'spaces') throw new Error('expected spaces');
		expect(outline.edges).toHaveLength(12);
		const onBorder = ([a, b]: [{ x: number; y: number }, { x: number; y: number }]) =>
			[a.x, b.x].every((x) => x === 900) ||
			[a.x, b.x].every((x) => x === 1200) ||
			[a.y, b.y].every((y) => y === 900) ||
			[a.y, b.y].every((y) => y === 1200);
		expect(outline.edges.every(onBorder)).toBe(true);
	});

	it('is a circle around the token on a gridless scene, as far as its centre can go', () => {
		expect(teleportOutline({ grid: gridless, token: token(10, 10), range: 6 })).toEqual({
			kind: 'circle',
			x: 1050,
			y: 1050,
			radius: 650,
		});
	});
});
