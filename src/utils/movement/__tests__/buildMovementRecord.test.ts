import { describe, expect, it } from 'vitest';
import { buildMovementRecord } from '../buildMovementRecord.js';
import { FORCED_MOVEMENT_ACTION } from '../movementActions.js';
import { MOVEMENT_OFFER_TAG_KEY } from '../movementOfferTag.js';

const GRID = 100;
const user = { id: 'u1' } as unknown as User;

type Waypoint = { x: number; y: number; action: string; movementId?: string | null };

function waypoint(gx: number, gy: number, movementId: string | null, action = 'walk'): Waypoint {
	return { x: gx * GRID, y: gy * GRID, action, movementId };
}

function makeToken(history: readonly Waypoint[] = []) {
	return {
		id: 't1',
		actor: null,
		movementHistory: history,
		parent: { id: 's1', grid: { isGridless: false, distance: 1 } },
		measureMovementPath(waypoints: { x: number; y: number }[]) {
			const segments: { distance: number; spaces: number }[] = [];
			for (let i = 1; i < waypoints.length; i++) {
				const dx = Math.abs(waypoints[i].x - waypoints[i - 1].x) / GRID;
				const dy = Math.abs(waypoints[i].y - waypoints[i - 1].y) / GRID;
				segments.push({ distance: Math.max(dx, dy), spaces: Math.max(dx, dy) });
			}
			return { segments };
		},
		getCompleteMovementPath(waypoints: { x: number; y: number }[]) {
			return waypoints.map(({ x, y }) => ({ x, y }));
		},
	};
}

function combatHolding(tokenId: string, sceneId: string, started = true) {
	return { started, combatants: [{ tokenId, sceneId }] };
}

function makeMovement(overrides: Partial<Parameters<typeof buildMovementRecord>[1]> = {}) {
	return {
		id: 'm1',
		chain: [],
		state: 'completed',
		constrained: false,
		passed: { waypoints: [waypoint(3, 0, 'm1')] },
		history: { recorded: { waypoints: [] }, unrecorded: { waypoints: [waypoint(0, 0, 'm1')] } },
		user,
		...overrides,
	};
}

describe('buildMovementRecord', () => {
	it('records a single leg from origin to stop', () => {
		const record = buildMovementRecord(makeToken(), makeMovement());
		expect(record).toMatchObject({
			movementId: 'm1',
			kind: 'regular',
			spaces: 3,
			spacesThisTurn: null,
			stopped: false,
			origin: { x: 0, y: 0 },
			stop: { x: 300, y: 0 },
		});
		expect(record?.path).toEqual([
			{ x: 0, y: 0 },
			{ x: 300, y: 0 },
		]);
	});

	it('counts only this chain when earlier history exists', () => {
		const earlier = [waypoint(0, 0, 'm0'), waypoint(0, 4, 'm0')];
		const movement = makeMovement({
			passed: { waypoints: [waypoint(2, 4, 'm1')] },
			history: { recorded: { waypoints: earlier }, unrecorded: { waypoints: [] } },
		});
		const record = buildMovementRecord(
			makeToken([...earlier, ...movement.passed.waypoints]),
			movement,
			[combatHolding('t1', 's1')],
		);
		expect(record?.spaces).toBe(2);
		expect(record?.spacesThisTurn).toBe(6);
		expect(record?.origin).toEqual({ x: 0, y: 400 });
		expect(record?.path).toEqual([
			{ x: 0, y: 400 },
			{ x: 200, y: 400 },
		]);
	});

	it('counts this turn in a started combat the client is not viewing', () => {
		const movement = makeMovement();
		const token = makeToken([waypoint(0, 0, 'm1'), ...movement.passed.waypoints]);
		const combats = [combatHolding('other', 's1'), combatHolding('t1', 's1')];
		expect(buildMovementRecord(token, movement, combats)?.spacesThisTurn).toBe(3);
	});

	it('has no count this turn when the combat holding the token has not started', () => {
		const movement = makeMovement();
		const token = makeToken([waypoint(0, 0, 'm1'), ...movement.passed.waypoints]);
		const combats = [combatHolding('t1', 's1', false), combatHolding('t1', 'other-scene')];
		expect(buildMovementRecord(token, movement, combats)?.spacesThisTurn).toBeNull();
	});

	it('keys a chained path on its first movement id', () => {
		const movement = makeMovement({
			id: 'm2',
			chain: ['m1'],
			passed: { waypoints: [waypoint(4, 0, 'm2')] },
			history: {
				recorded: { waypoints: [] },
				unrecorded: { waypoints: [waypoint(0, 0, 'm1'), waypoint(2, 0, 'm1')] },
			},
		});
		const record = buildMovementRecord(makeToken(), movement);
		expect(record?.movementId).toBe('m1');
		expect(record?.spaces).toBe(4);
	});

	it('starts a drag through a waypoint at the first leg origin', () => {
		const movement = makeMovement({
			id: 'm2',
			chain: ['m1'],
			passed: { waypoints: [waypoint(3, 3, 'm2')] },
			history: {
				recorded: { waypoints: [] },
				unrecorded: { waypoints: [waypoint(0, 0, 'm1'), waypoint(3, 0, 'm1')] },
			},
		});
		const record = buildMovementRecord(makeToken(), movement);
		expect(record?.spaces).toBe(6);
		expect(record?.origin).toEqual({ x: 0, y: 0 });
		expect(record?.stop).toEqual({ x: 300, y: 300 });
		expect(record?.path).toEqual([
			{ x: 0, y: 0 },
			{ x: 300, y: 0 },
			{ x: 300, y: 300 },
		]);
	});

	it('starts a drag through a waypoint after earlier history at the last history waypoint', () => {
		const earlier = [waypoint(0, 0, 'm0'), waypoint(0, 4, 'm0')];
		const movement = makeMovement({
			id: 'm2',
			chain: ['m1'],
			passed: { waypoints: [waypoint(2, 2, 'm2')] },
			history: {
				recorded: { waypoints: [...earlier, waypoint(2, 4, 'm1')] },
				unrecorded: { waypoints: [] },
			},
		});
		const record = buildMovementRecord(makeToken(), movement);
		expect(record?.spaces).toBe(4);
		expect(record?.origin).toEqual({ x: 0, y: 400 });
		expect(record?.path).toEqual([
			{ x: 0, y: 400 },
			{ x: 200, y: 400 },
			{ x: 200, y: 200 },
		]);
	});

	it('starts at the position core wrote after a gap in the history', () => {
		const earlier = [waypoint(0, 0, 'm0'), waypoint(0, 4, 'm0')];
		const movement = makeMovement({
			id: 'm2',
			chain: ['m1'],
			passed: { waypoints: [waypoint(7, 7, 'm2')] },
			history: {
				recorded: { waypoints: earlier },
				unrecorded: { waypoints: [waypoint(5, 5, 'm1', 'displace'), waypoint(5, 7, 'm1')] },
			},
		});
		const record = buildMovementRecord(makeToken(), movement);
		expect(record?.spaces).toBe(4);
		expect(record?.origin).toEqual({ x: 500, y: 500 });
		expect(record?.path).toEqual([
			{ x: 500, y: 500 },
			{ x: 500, y: 700 },
			{ x: 700, y: 700 },
		]);
	});

	it('starts a one-waypoint teleport at the last history waypoint', () => {
		const earlier = [waypoint(0, 0, 'm0'), waypoint(0, 4, 'm0')];
		const movement = makeMovement({
			passed: { waypoints: [waypoint(6, 4, 'm1', 'displace')] },
			history: { recorded: { waypoints: earlier }, unrecorded: { waypoints: [] } },
		});
		const record = buildMovementRecord(makeToken(), movement);
		expect(record).toMatchObject({ kind: 'teleport', spaces: 0, origin: { x: 0, y: 400 } });
		expect(record?.path).toEqual([
			{ x: 0, y: 400 },
			{ x: 600, y: 400 },
		]);
	});

	it('counts the spaces of a teleport apart, never as spaces moved', () => {
		const earlier = [waypoint(0, 0, 'm0'), waypoint(0, 4, 'm0')];
		const movement = makeMovement({
			passed: { waypoints: [waypoint(5, 4, 'm1', 'displace')] },
			history: { recorded: { waypoints: earlier }, unrecorded: { waypoints: [] } },
		});
		const record = buildMovementRecord(makeToken(), movement);
		expect(record).toMatchObject({ spaces: 0, costSpaces: 0, teleportSpaces: 5 });
	});

	it('has no teleport spaces for a walk', () => {
		expect(buildMovementRecord(makeToken(), makeMovement())?.teleportSpaces).toBe(0);
	});

	it('reads the kind from the last waypoint', () => {
		const movement = makeMovement({
			passed: { waypoints: [waypoint(1, 0, 'm1', FORCED_MOVEMENT_ACTION)] },
		});
		expect(buildMovementRecord(makeToken(), movement)?.kind).toBe('forced');
	});

	it('flags a path the mover stopped', () => {
		expect(buildMovementRecord(makeToken(), makeMovement({ state: 'stopped' }))?.stopped).toBe(
			true,
		);
	});

	it('flags a path a wall or terrain constrained', () => {
		expect(buildMovementRecord(makeToken(), makeMovement({ constrained: true }))?.stopped).toBe(
			true,
		);
	});

	it('names the Movement Offer the drag was made under, and none otherwise', () => {
		const tag = { messageId: 'card', offerId: 'n1.tok' };
		const constrainOptions = { ignoreWalls: false, [MOVEMENT_OFFER_TAG_KEY]: tag };
		expect(buildMovementRecord(makeToken(), makeMovement({ constrainOptions }))?.offer).toEqual(
			tag,
		);
		expect(buildMovementRecord(makeToken(), makeMovement())?.offer).toBeNull();
	});

	it('returns null when nothing was passed', () => {
		expect(
			buildMovementRecord(makeToken(), makeMovement({ passed: { waypoints: [] } })),
		).toBeNull();
	});

	it('records what the Movement cost next to its distance, for this chain only', () => {
		const earlier = [waypoint(0, 0, 'm0'), waypoint(0, 4, 'm0')];
		const movement = makeMovement({
			passed: { waypoints: [waypoint(2, 4, 'm1'), waypoint(3, 4, 'm1')] },
			history: { recorded: { waypoints: earlier }, unrecorded: { waypoints: [] } },
		});
		const token = makeToken();
		const measure = token.measureMovementPath;
		// The first leg of this chain crosses difficult terrain.
		const costs = [9, 2, 1];
		token.measureMovementPath = (waypoints) => ({
			segments: measure(waypoints).segments.map((segment, index) => ({
				...segment,
				cost: segment.distance * costs[index],
			})),
		});
		const record = buildMovementRecord(token, movement);
		expect(record?.spaces).toBe(3);
		expect(record?.costSpaces).toBe(5);
	});

	it('records a cost equal to the distance when the path has no cost of its own', () => {
		const record = buildMovementRecord(makeToken(), makeMovement());
		expect(record).toMatchObject({ spaces: 3, costSpaces: 3 });
	});
});
