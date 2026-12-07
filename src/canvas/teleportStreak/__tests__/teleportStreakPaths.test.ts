import { describe, expect, it } from 'vitest';
import { pointAlong, teleportStreakPaths } from '../teleportStreakPaths.js';

interface Waypoint {
	x: number;
	y: number;
	width?: number;
	action?: string;
}

/** The centre of a token whose top-left corner is at the waypoint, on a grid of 100 px. */
const centerOf = ({ x, y, width = 1 }: Waypoint) => ({ x: x + width * 50, y: y + width * 50 });

function move(origin: Waypoint, ...waypoints: Waypoint[]) {
	return { origin, passed: { waypoints } };
}

describe('teleportStreakPaths', () => {
	it('gives a blink move a streak from the centre where it started to the centre where it ended', () => {
		expect(
			teleportStreakPaths(move({ x: 0, y: 0 }, { x: 500, y: 200, action: 'blink' }), centerOf),
		).toEqual({
			paths: [
				[
					{ x: 50, y: 50 },
					{ x: 550, y: 250 },
				],
			],
			onlyTeleports: true,
		});
	});

	it('gives no streak to a displace move or a walk', () => {
		for (const action of ['displace', 'walk', 'fly']) {
			expect(
				teleportStreakPaths(move({ x: 0, y: 0 }, { x: 500, y: 200, action }), centerOf).paths,
			).toEqual([]);
		}
	});

	it('takes the centre of a token larger than 1 space', () => {
		const { paths } = teleportStreakPaths(
			move({ x: 0, y: 0, width: 2 }, { x: 600, y: 0, width: 2, action: 'blink' }),
			centerOf,
		);
		expect(paths).toEqual([
			[
				{ x: 100, y: 100 },
				{ x: 700, y: 100 },
			],
		]);
	});

	it('makes one streak through blink waypoints that follow each other', () => {
		const { paths } = teleportStreakPaths(
			move({ x: 0, y: 0 }, { x: 300, y: 0, action: 'blink' }, { x: 300, y: 300, action: 'blink' }),
			centerOf,
		);
		expect(paths).toEqual([
			[
				{ x: 50, y: 50 },
				{ x: 350, y: 50 },
				{ x: 350, y: 350 },
			],
		]);
	});

	it('makes a streak for each blink part of a move that also walks, and says the move is not only teleports', () => {
		expect(
			teleportStreakPaths(
				move(
					{ x: 0, y: 0 },
					{ x: 300, y: 0, action: 'blink' },
					{ x: 400, y: 0, action: 'walk' },
					{ x: 400, y: 400, action: 'blink' },
				),
				centerOf,
			),
		).toEqual({
			paths: [
				[
					{ x: 50, y: 50 },
					{ x: 350, y: 50 },
				],
				[
					{ x: 450, y: 50 },
					{ x: 450, y: 450 },
				],
			],
			onlyTeleports: false,
		});
	});

	it('gives no streak to a blink that ends where it started', () => {
		expect(
			teleportStreakPaths(move({ x: 0, y: 0 }, { x: 0, y: 0, action: 'blink' }), centerOf).paths,
		).toEqual([]);
	});
});

describe('pointAlong', () => {
	const path = [
		{ x: 0, y: 0 },
		{ x: 300, y: 0 },
		{ x: 300, y: 100 },
	];

	it('walks the path by its length, around a corner', () => {
		expect(pointAlong(path, 0)).toEqual({ x: 0, y: 0 });
		expect(pointAlong(path, 0.5)).toEqual({ x: 200, y: 0 });
		expect(pointAlong(path, 0.875)).toEqual({ x: 300, y: 50 });
		expect(pointAlong(path, 1)).toEqual({ x: 300, y: 100 });
	});
});
