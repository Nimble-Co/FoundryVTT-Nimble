import { describe, expect, it } from 'vitest';
import { standInCreature, standInOwl } from '../../../../tests/fixtures/actorTransformation.js';
import { placeOf, standInScene } from '../../../../tests/fixtures/standInScene.js';
import { endActorTransformation } from '../endActorTransformation.js';
import { startActorTransformation } from '../startActorTransformation.js';

const TINY = { width: 0.5, height: 0.5, depth: 0.5 };
const tinyOwl = () => standInOwl({ size: 'tiny', token: TINY });

const wide = (spaces: number) => ({ width: spaces, height: spaces, depth: spaces });
const beast = (spaces: number) =>
	standInCreature({ name: 'Beast', type: 'npc', token: wide(spaces) });

describe('the size of a token in a Form', () => {
	it('is the size of the creature’s token, around the same centre', async () => {
		const tessa = standInCreature();
		const scene = standInScene();
		const token = scene.place(tessa, { x: 300, y: 500 });

		await startActorTransformation(tessa, { creature: tinyOwl() });

		expect(placeOf(token)).toEqual({ x: 325, y: 525, width: 0.5, height: 0.5 });
		expect(scene.writes).toHaveLength(1);
		expect(scene.writes[0].options).toMatchObject({ nimbleActorTransformSize: true });
	});

	it('goes back at the end to the size that each token had, and the token stores nothing more', async () => {
		const tessa = standInCreature();
		const scene = standInScene();
		const usual = scene.place(tessa, { x: 300, y: 500 });
		const wide = scene.place(tessa, { x: 600, y: 600, width: 3, height: 3 });
		const before = structuredClone([usual._source, wide._source]);

		await startActorTransformation(tessa, { creature: tinyOwl() });
		expect(placeOf(wide)).toEqual({ x: 725, y: 725, width: 0.5, height: 0.5 });

		await endActorTransformation(tessa);
		expect([usual._source, wide._source]).toEqual(before);
	});
});

describe('the shape of a token', () => {
	const HEX = 0;

	it('is the one it has in its scene, not the one of the scene that the user views', async () => {
		const tessa = standInCreature();
		const token = standInScene().place(tessa, { shape: HEX });
		token._source._movementHistory = [{ ...token._source, action: 'walk' }];

		await startActorTransformation(tessa, { creature: beast(2) });

		expect(token._source).toMatchObject({ width: 2, shape: HEX });
		expect(token._source._movementHistory[0]).toMatchObject({ width: 2, shape: HEX });
		expect(tessa.effects[0].system.form).toMatchObject({
			tokenSize: { width: 2, height: 2, depth: 2 },
		});

		await endActorTransformation(tessa);
		expect(token._source).toMatchObject({ width: 1, shape: HEX });
	});
});

describe('what a GM or a player does during the Form', () => {
	it('stays, when the GM gives a token another size', async () => {
		const tessa = standInCreature();
		const scene = standInScene();
		const token = scene.place(tessa, { x: 300, y: 500 });
		const other = scene.place(tessa, { x: 800, y: 800 });
		await startActorTransformation(tessa, { creature: tinyOwl() });
		Object.assign(token._source, { x: 300, y: 500, width: 2, height: 2 });

		await endActorTransformation(tessa);

		expect(placeOf(token)).toEqual({ x: 300, y: 500, width: 2, height: 2 });
		expect(token._source.flags).toEqual({});
		expect(placeOf(other)).toEqual({ x: 800, y: 800, width: 1, height: 1 });
	});

	it('stays only where the GM made the change: a depth that the GM did not set goes back', async () => {
		const tessa = standInCreature();
		const token = standInScene().place(tessa);
		await startActorTransformation(tessa, { creature: tinyOwl() });
		Object.assign(token._source, { width: 2, height: 2 });

		await endActorTransformation(tessa);

		expect(token._source).toMatchObject({ width: 2, height: 2, depth: 1 });
	});

	it('stays, when a token moves, also to another elevation or level', async () => {
		const tessa = standInCreature();
		const token = standInScene().place(tessa, { x: 300, y: 500 });
		await startActorTransformation(tessa, { creature: tinyOwl() });
		Object.assign(token._source, { x: 1225, y: 25, elevation: 30, level: 'roof' });

		await endActorTransformation(tessa);

		expect(placeOf(token)).toEqual({ x: 1200, y: 0, width: 1, height: 1 });
		expect(token._source).toMatchObject({ elevation: 30, level: 'roof' });
	});
});

describe('tokens in more scenes', () => {
	it('all change, with one write for each scene', async () => {
		const tessa = standInCreature();
		const scenes = [standInScene(), standInScene()];
		const tokens = scenes.flatMap((scene) => [
			scene.place(tessa, { x: 300, y: 500 }),
			scene.place(tessa, { x: 700, y: 500 }),
		]);
		const widths = () => tokens.map(({ _source: { width } }) => width);

		await startActorTransformation(tessa, { creature: tinyOwl() });
		expect(widths()).toEqual([0.5, 0.5, 0.5, 0.5]);

		await endActorTransformation(tessa);
		expect(widths()).toEqual([1, 1, 1, 1]);
		expect(scenes.map(({ writes }) => writes.length)).toEqual([2, 2]);
	});
});

describe('the recorded movement of a token', () => {
	const waypoint = (x: number, y: number, spaces: number) => ({
		x,
		y,
		...wide(spaces),
		shape: 4,
		action: 'walk',
		movementId: 'move1',
	});

	it('keeps its path, with the size that the token has now', async () => {
		const tessa = standInCreature();
		const token = standInScene().place(tessa, { x: 500, y: 600 });
		const path = [waypoint(300, 500, 1), waypoint(400, 600, 1), waypoint(500, 600, 1)];
		token._source._movementHistory = structuredClone(path);

		await startActorTransformation(tessa, { creature: tinyOwl() });

		expect(token._source._movementHistory).toEqual([
			waypoint(325, 525, 0.5),
			waypoint(425, 625, 0.5),
			waypoint(525, 625, 0.5),
		]);
		// Core sees no gap between the last recorded place and the place of the token.
		expect(placeOf(token)).toMatchObject({ x: 525, y: 625 });

		await endActorTransformation(tessa);
		expect(token._source._movementHistory).toEqual(path);
	});

	it('moves with a token that is not on the grid, so each step stays as long', async () => {
		const tessa = standInCreature();
		const token = standInScene().place(tessa, { x: 530, y: 600 });
		token._source._movementHistory = [waypoint(300, 600, 1), waypoint(530, 600, 1)];

		await startActorTransformation(tessa, { creature: beast(2) });

		expect(token._source._movementHistory).toEqual([waypoint(250, 550, 2), waypoint(480, 550, 2)]);
	});

	it.each([
		{ spaces: 1, path: [350, 600] },
		{ spaces: 2, path: [250, 500] },
	])('keeps its length when a Tiny token becomes $spaces wide', async ({ spaces, path }) => {
		const owl = standInCreature({ token: TINY });
		// At other corners of their spaces: 2.5 spaces, which the system counts as 3.
		const token = standInScene().place(owl, { x: 600, y: 600, ...TINY });
		token._source._movementHistory = [waypoint(350, 600, 0.5), waypoint(600, 600, 0.5)];

		await startActorTransformation(owl, { creature: beast(spaces) });

		expect(token._source._movementHistory.map(({ x }) => x)).toEqual(path);
		expect(token._source.x).toBe(path[1]);
	});

	it('keeps the centre of a place where the token had another size', async () => {
		const tessa = standInCreature();
		const token = standInScene().place(tessa, { x: 300, y: 500 });
		token._source._movementHistory = [waypoint(200, 400, 3), waypoint(300, 500, 1)];

		await startActorTransformation(tessa, { creature: tinyOwl() });

		expect(token._source._movementHistory).toEqual([
			waypoint(325, 525, 0.5),
			waypoint(325, 525, 0.5),
		]);
	});
});

describe('the size of a transformed actor', () => {
	it('is the size of the creature, until the end', async () => {
		const tessa = standInCreature();

		await startActorTransformation(tessa, { creature: tinyOwl() });
		expect(tessa.size()).toBe('tiny');

		await endActorTransformation(tessa);
		expect(tessa.size()).toBe('medium');
	});

	it('changes before the rules read it', async () => {
		const tessa = standInCreature();

		await startActorTransformation(tessa, { creature: tinyOwl() });

		const [size] = tessa.effects[0].system.changes.filter(({ key }) =>
			key.endsWith('sizeCategory'),
		);
		expect(size).toMatchObject({ value: 'tiny', phase: 'initial' });
	});
});

describe('the place of a token that changes size', () => {
	async function roundTrip(
		from: { x: number; y: number; spaces: number },
		spaces: number,
		grid?: { gridless: boolean },
	) {
		const tessa = standInCreature();
		const token = standInScene(grid).place(tessa, { x: from.x, y: from.y, ...wide(from.spaces) });
		await startActorTransformation(tessa, { creature: beast(spaces) });
		const during = placeOf(token);
		await endActorTransformation(tessa);
		const after = placeOf(token);
		return { during: [during.x, during.y], after: [after.x, after.y] };
	}

	it.each([
		// Two or four places are as near: it grows from its own space, and shrinks back to it.
		['Medium to Large', { x: 300, y: 500, spaces: 1 }, 2, [300, 500]],
		['Large to Medium', { x: 300, y: 500, spaces: 2 }, 1, [300, 500]],
		['Large to Tiny', { x: 300, y: 500, spaces: 2 }, 0.5, [350, 550]],
		['Large to Huge', { x: 300, y: 500, spaces: 2 }, 3, [300, 500]],
		['Medium to Huge', { x: 300, y: 500, spaces: 1 }, 3, [200, 400]],
		['Medium to Gargantuan', { x: 300, y: 500, spaces: 1 }, 4, [200, 400]],
		['Tiny in the middle of its space to Medium', { x: 325, y: 525, spaces: 0.5 }, 1, [300, 500]],
		['Tiny in a corner of its space to Medium', { x: 300, y: 500, spaces: 0.5 }, 1, [300, 500]],
		['Tiny in a corner of its space to Large', { x: 350, y: 550, spaces: 0.5 }, 2, [300, 500]],
	])('keeps it on the grid: %s', async (_case, from, spaces, during) => {
		expect(await roundTrip(from, spaces)).toEqual({ during, after: [from.x, from.y] });
	});

	it('goes to the centre rule at the end when the token moved during the Form', async () => {
		const tessa = standInCreature();
		const token = standInScene().place(tessa, { x: 300, y: 500, ...wide(0.5) });
		await startActorTransformation(tessa, { creature: beast(1) });
		Object.assign(token._source, { x: 600, y: 500 });

		await endActorTransformation(tessa);

		expect(placeOf(token)).toMatchObject({ x: 625, y: 525, width: 0.5 });
	});

	it('stays near the place of the second Form at the end when the token moved before a change of form', async () => {
		const tessa = standInCreature();
		const token = standInScene().place(tessa, { x: 300, y: 500, ...wide(1) });
		await startActorTransformation(tessa, { creature: beast(2) });
		Object.assign(token._source, { x: 900, y: 500 });
		await startActorTransformation(tessa, { creature: beast(0.5), change: true });
		const during = placeOf(token);

		await endActorTransformation(tessa);

		const after = placeOf(token);
		expect(after.width).toBe(1);
		expect(Math.abs(after.x - during.x)).toBeLessThanOrEqual(100);
		expect(Math.abs(after.y - during.y)).toBeLessThanOrEqual(100);
	});

	it('keeps the exact centre of a token that is not on the grid', async () => {
		expect(await roundTrip({ x: 333, y: 512, spaces: 1 }, 2)).toEqual({
			during: [283, 462],
			after: [333, 512],
		});
	});

	it('is the same after the end, when a Tiny token off the grid is only 1 px from a place on it', async () => {
		const tessa = standInCreature();
		const token = standInScene().place(tessa, { x: 826, y: 726 });

		await startActorTransformation(tessa, { creature: tinyOwl() });
		expect(placeOf(token)).toMatchObject({ x: 851, y: 751 });

		await endActorTransformation(tessa);
		expect(placeOf(token)).toMatchObject({ x: 826, y: 726 });
	});

	it('keeps the exact centre on a scene with no grid', async () => {
		expect(await roundTrip({ x: 300, y: 500, spaces: 1 }, 2, { gridless: true })).toEqual({
			during: [250, 450],
			after: [300, 500],
		});
	});
});
