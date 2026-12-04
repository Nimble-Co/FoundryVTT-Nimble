export const TELEPORT_STREAK_ACTION = 'blink';

export interface StreakPoint {
	x: number;
	y: number;
}

interface StreakMovement<W> {
	origin: W;
	passed: { waypoints: (W & { action?: string })[] };
}

/**
 * The streaks of one token move: one path for each run of `blink` waypoints, through the token's
 * centre at each of them. `onlyTeleports` is true when every part of the move is a `blink`.
 */
export function teleportStreakPaths<W>(
	movement: StreakMovement<W>,
	centerOf: (waypoint: W) => StreakPoint,
): { paths: StreakPoint[][]; onlyTeleports: boolean } {
	const paths: StreakPoint[][] = [];
	let previous = movement.origin;
	let run: StreakPoint[] | null = null;
	let onlyTeleports = true;
	for (const waypoint of movement.passed.waypoints) {
		if (waypoint.action === TELEPORT_STREAK_ACTION) {
			run ??= [centerOf(previous)];
			run.push(centerOf(waypoint));
		} else {
			onlyTeleports = false;
			if (run) paths.push(run);
			run = null;
		}
		previous = waypoint;
	}
	if (run) paths.push(run);
	return { paths: paths.filter((path) => pathLength(path) > 0), onlyTeleports };
}

export function pathLength(path: StreakPoint[]): number {
	let length = 0;
	for (let i = 1; i < path.length; i++) {
		length += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
	}
	return length;
}

/** The point at `progress` (0 to 1) of the way along the path. */
export function pointAlong(path: StreakPoint[], progress: number): StreakPoint {
	let left = pathLength(path) * Math.min(1, Math.max(0, progress));
	for (let i = 1; i < path.length; i++) {
		const from = path[i - 1];
		const to = path[i];
		const step = Math.hypot(to.x - from.x, to.y - from.y);
		if (left <= step && step > 0) {
			const k = left / step;
			return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
		}
		left -= step;
	}
	return { ...path[path.length - 1] };
}
