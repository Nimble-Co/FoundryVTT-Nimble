import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CoreHooks } from '../../../../tests/fixtures/coreHooks.js';

interface Place {
	x: number;
	y: number;
	width: number;
	height: number;
}

const GRID = {
	isGridless: false,
	isSquare: true,
	size: 100,
	distance: 1,
	measurePath: ([from, to]: { i: number; j: number }[]) => ({
		distance: Math.max(Math.abs(from.i - to.i), Math.abs(from.j - to.j)),
	}),
};

/** A combatant whose token is shown at `place`, as while core animates a change. */
function combatantAt(id: string, disposition: number, place: Place) {
	const document = {
		id,
		...place,
		_source: { ...place },
		disposition,
		parent: { grid: GRID },
		getOccupiedGridSpaceOffsets({ x, y, width, height }: Place) {
			const spaces = (length: number) => [...Array(Math.ceil(length)).keys()];
			return spaces(height).flatMap((i) =>
				spaces(width).map((j) => ({
					i: Math.floor(y / GRID.size) + i,
					j: Math.floor(x / GRID.size) + j,
				})),
			);
		},
	};
	const update = vi.fn();
	return {
		document,
		update,
		combatant: {
			sceneId: 'scene1',
			token: { object: { document } },
			actor: { getFlag: () => undefined, update },
		},
	};
}

describe('the count of adjacent enemies, when a token changes size', () => {
	let hooks: CoreHooks;
	const placeAt = (x: number, spaces: number): Place => ({
		x,
		y: 800,
		width: spaces,
		height: spaces,
	});

	beforeEach(async () => {
		vi.resetModules();
		hooks = new CoreHooks();
		vi.stubGlobal('Hooks', hooks);
		vi.stubGlobal('canvas', { ready: true, scene: { id: 'scene1' } });
		const { default: registerAdjacencySync } = await import('../adjacencySync.js');
		registerAdjacencySync();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	/** Core stores the change, then calls the hook, and then animates the place and the size. */
	async function countAfter(from: Place, to: Place, changes: Partial<Place>) {
		const hero = combatantAt('hero', CONST.TOKEN_DISPOSITIONS.FRIENDLY, from);
		const enemy = combatantAt('enemy', CONST.TOKEN_DISPOSITIONS.HOSTILE, placeAt(1100, 1));
		vi.stubGlobal('game', {
			...game,
			user: { isGM: true },
			combat: { active: true, combatants: { contents: [hero.combatant, enemy.combatant] } },
		});
		Object.assign(hero.document._source, to);
		hooks.call('updateToken', hero.document, changes);
		await vi.waitFor(() => expect(hero.update).toHaveBeenCalled());
		const [change] = hero.update.mock.calls[0] as [Record<string, object>];
		return Object.values(change)[0];
	}

	it('counts again when it grows and its corner stays', async () => {
		expect(
			await countAfter(placeAt(900, 1), placeAt(900, 2), { width: 2, height: 2 }),
		).toMatchObject({ enemiesAdjacentCount: 1 });
	});

	it('counts with its new size, not with the size that the canvas still shows', async () => {
		expect(
			await countAfter(placeAt(900, 2), placeAt(900, 1), { x: 900, width: 1, height: 1 }),
		).toMatchObject({ enemiesAdjacentCount: 0 });
	});
});
