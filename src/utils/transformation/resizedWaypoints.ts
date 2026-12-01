import { type PlacedToken, resizedPlace } from './resizedPlace.js';
import { sameTokenSize, type TokenPlace, tokenSizeOf } from './tokenSize.js';

/**
 * The places of an earlier move, after its token changed size and went `from` one place `to` another.
 * Places with the size of the token all move as it did, so the steps between them stay as long.
 */
export function resizedWaypoints<Waypoint extends TokenPlace>(
	token: PlacedToken,
	waypoints: readonly Waypoint[],
	from: TokenPlace,
	to: TokenPlace,
): Waypoint[] {
	const size = tokenSizeOf(to);
	return waypoints.map((waypoint) => ({
		...waypoint,
		...(sameTokenSize(waypoint, from)
			? { ...size, x: waypoint.x + to.x - from.x, y: waypoint.y + to.y - from.y }
			: resizedPlace(token, waypoint, size)),
	}));
}
