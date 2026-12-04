import { playTeleportStreak, type StreakToken } from './teleportStreak.js';
import { type StreakPoint, teleportStreakPaths } from './teleportStreakPaths.js';

interface MovedWaypoint {
	x: number;
	y: number;
	action?: string;
}

interface MovedToken {
	parent: unknown;
	hidden: boolean;
	isOwner: boolean;
	object: unknown;
	getCenterPoint(waypoint: MovedWaypoint): StreakPoint;
}

interface TokenMovement {
	origin: MovedWaypoint;
	passed: { waypoints: MovedWaypoint[] };
}

/**
 * The `moveToken` hook: plays a streak for each `blink` part of a move on the scene on the screen,
 * in the colour of the user who moved the token. A hidden token shows only to the GM. A player who
 * does not own the token sees it only if they can see one end of the teleport, and then only the
 * parts that are in their vision.
 */
export function showTeleportStreaks(
	document: MovedToken,
	movement: TokenMovement,
	_operation: unknown,
	user: { color?: unknown } | null,
): void {
	if (!canvas?.ready || document.parent !== canvas.scene) return;
	const token = document.object as StreakToken | null;
	if (!token) return;
	const isGM = !!game.user?.isGM;
	if (document.hidden && !isGM) return;

	const { paths, onlyTeleports } = teleportStreakPaths(movement, (waypoint) =>
		document.getCenterPoint(waypoint),
	);
	const color = Number(user?.color ?? game.user?.color ?? 0xffffff);
	for (const path of paths) {
		if (!isGM && !document.isOwner && !seesAnEnd(token, path)) continue;
		playTeleportStreak({ token, path, color, fadeToken: onlyTeleports });
	}
}

function seesAnEnd(token: StreakToken, path: StreakPoint[]): boolean {
	if (!canvas!.visibility!.tokenVision) return true;
	const tolerance = (canvas?.grid?.size ?? 100) / 4;
	return [path[0], path[path.length - 1]].some((point) =>
		canvas!.visibility!.testVisibility(point, { tolerance, object: token as never }),
	);
}
