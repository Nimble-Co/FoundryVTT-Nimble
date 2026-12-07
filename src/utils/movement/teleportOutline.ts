import type { GridOffset } from '#types/movement.js';

export interface OutlinePoint {
	x: number;
	y: number;
}

/** The slice of a scene grid that the outline of a teleport reads. */
export interface OutlineGrid {
	isGridless: boolean;
	size: number;
	distance: number;
	getOffset(point: OutlinePoint): GridOffset;
	getCenterPoint(offset: GridOffset): OutlinePoint;
	getVertices(offset: GridOffset): OutlinePoint[];
	measurePath(waypoints: (OutlinePoint | GridOffset)[]): { distance: number };
}

/** Where the token stands when the drag starts, and the spaces it fills there. */
export interface OutlineToken {
	x: number;
	y: number;
	width: number;
	height: number;
	spaces: GridOffset[];
}

export type TeleportOutline =
	| { kind: 'spaces'; spaces: GridOffset[]; edges: [OutlinePoint, OutlinePoint][] }
	| { kind: 'circle'; x: number; y: number; radius: number };

const EPSILON = 1e-6;
const key = ({ i, j }: GridOffset) => `${i},${j}`;
const pointKey = ({ x, y }: OutlinePoint) => `${Math.round(x)},${Math.round(y)}`;

/**
 * The spaces a teleport of `range` spaces can put the token on: each place within range, measured
 * the way the ruler measures the move, with the spaces the token fills there. On a gridless scene it
 * is a circle as far as the token's centre can go. `canSee` leaves out the spaces whose centre the
 * creature cannot see. This only guides the drag: it never stops one.
 */
export function teleportOutline(input: {
	grid: OutlineGrid;
	token: OutlineToken;
	range: number;
	canSee?: (point: OutlinePoint) => boolean;
}): TeleportOutline {
	const { grid, token, canSee } = input;
	const range = Math.max(0, input.range);
	if (grid.isGridless) {
		return {
			kind: 'circle',
			x: token.x + (token.width * grid.size) / 2,
			y: token.y + (token.height * grid.size) / 2,
			radius: range * grid.size + (Math.max(token.width, token.height) * grid.size) / 2,
		};
	}

	const [anchor] = [...token.spaces].sort((a, b) => a.i - b.i || a.j - b.j);
	if (!anchor) return { kind: 'spaces', spaces: [], edges: [] };
	const anchorCenter = grid.getCenterPoint(anchor);
	const starts = token.spaces.map((space) => grid.getCenterPoint(space));
	const limit = range * grid.distance + EPSILON;
	const reach = Math.ceil(range) + 1;

	const spaces = new Map<string, GridOffset>();
	for (let i = anchor.i - reach; i <= anchor.i + reach; i++) {
		for (let j = anchor.j - reach; j <= anchor.j + reach; j++) {
			const place = { i, j };
			if (grid.measurePath([anchor, place]).distance > limit) continue;
			// Each place moves the token by the step between two space centres, so its spaces move with it.
			const center = grid.getCenterPoint(place);
			const dx = center.x - anchorCenter.x;
			const dy = center.y - anchorCenter.y;
			for (const start of starts) {
				const point = { x: start.x + dx, y: start.y + dy };
				const space = grid.getOffset(point);
				if (spaces.has(key(space)) || (canSee && !canSee(point))) continue;
				spaces.set(key(space), space);
			}
		}
	}
	const list = [...spaces.values()];
	return { kind: 'spaces', spaces: list, edges: borderEdges(grid, list) };
}

/** The edges of the spaces that only one of them has: the border of the area, and of any hole in it. */
function borderEdges(grid: OutlineGrid, spaces: GridOffset[]): [OutlinePoint, OutlinePoint][] {
	const edges = new Map<string, { edge: [OutlinePoint, OutlinePoint]; count: number }>();
	for (const space of spaces) {
		const vertices = grid.getVertices(space);
		vertices.forEach((from, index) => {
			const to = vertices[(index + 1) % vertices.length];
			const id = [pointKey(from), pointKey(to)].sort().join('|');
			const found = edges.get(id);
			if (found) found.count++;
			else edges.set(id, { edge: [from, to], count: 1 });
		});
	}
	return [...edges.values()].filter(({ count }) => count === 1).map(({ edge }) => edge);
}
