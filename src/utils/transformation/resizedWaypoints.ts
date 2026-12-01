import { type PlacedToken, resizedPlace } from './resizedPlace.js';
import { sameTokenSize, type TokenPlace, tokenSizeOf } from './tokenSize.js';

interface GridOffset {
	i: number;
	j: number;
}

export interface MeasuredToken extends PlacedToken {
	parent: {
		grid: { isGridless: boolean; getCenterPoint(space: GridOffset): { x: number; y: number } };
	};
	_positionToGridOffset(place: TokenPlace): GridOffset;
}

/**
 * The places of an earlier move, after its token changed size and went `from` one place `to` another.
 * Each place with the size of the token stays as many spaces from it as it was.
 */
export function resizedWaypoints<Waypoint extends TokenPlace>(
	token: MeasuredToken,
	waypoints: readonly Waypoint[],
	from: TokenPlace,
	to: TokenPlace,
): Waypoint[] {
	/** Core measures a move between these points. */
	const spaceOf = (place: TokenPlace) =>
		token.parent.grid.getCenterPoint(token._positionToGridOffset(place));
	const [before, after] = [spaceOf(from), spaceOf(to)];
	return waypoints.map((waypoint) => {
		const place = resizedPlace(token, waypoint, tokenSizeOf(to));
		if (!sameTokenSize(waypoint, from)) return { ...waypoint, ...place };
		const [was, is] = [spaceOf(waypoint), spaceOf(place)];
		return {
			...waypoint,
			...place,
			x: place.x + (was.x - before.x) - (is.x - after.x),
			y: place.y + (was.y - before.y) - (is.y - after.y),
		};
	});
}
