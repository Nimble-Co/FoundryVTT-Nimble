import type { TokenPlace, TokenSize } from './tokenSize.js';

interface Point {
	x: number;
	y: number;
}

export interface PlacedToken {
	parent: { grid: { isGridless: boolean } };
	getCenterPoint(place: TokenPlace): Point;
	getSnappedPosition(place: TokenPlace): Point;
}

/** In pixels. Core rounds the place of a token, so equal distances can differ by this. */
const ROUNDING = 2;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Not 1: then two places that are as near can be equal in `order`. */
const Y_WEIGHT = 3;

const order = ({ x, y }: Point) => x + Y_WEIGHT * y;

/**
 * Where a token at `place` goes with a new size: its centre stays as near as the grid allows. When
 * places are as near, a token that grows takes the last one in `order`, and one that shrinks the first
 * one. So it goes back to the same place.
 */
export function resizedPlace(token: PlacedToken, place: TokenPlace, size: TokenSize): TokenPlace {
	const grows = (size.width - place.width || size.height - place.height) > 0;
	const resized = { ...size, shape: place.shape };
	const centre = token.getCenterPoint(place);
	const middle = token.getCenterPoint({ ...resized, x: 0, y: 0 });
	const exact = { x: centre.x - middle.x, y: centre.y - middle.y };
	// A half goes the other way when the token shrinks. Adding 0 makes -0 a normal 0.
	const round = (value: number) => (grows ? Math.round(value) : -Math.round(-value)) + 0;
	const at = ({ x, y }: Point) => ({ ...resized, x: round(x), y: round(y) });

	// Core rounds x and y to whole pixels, so a place on the grid is less than 1 px from the exact one.
	const onGrid = distance(place, token.getSnappedPosition(place)) < 1;
	if (token.parent.grid.isGridless || !onGrid) return at(exact);

	const steps = [-ROUNDING, 0, ROUNDING];
	const near = steps.flatMap((x) =>
		steps.map((y) => token.getSnappedPosition({ ...resized, x: exact.x + x, y: exact.y + y })),
	);
	const shortest = Math.min(...near.map((point) => distance(point, exact)));
	const nearest = near
		.filter((point) => distance(point, exact) < shortest + ROUNDING)
		.sort((a, b) => order(a) - order(b));
	return at(nearest[grows ? nearest.length - 1 : 0]);
}
