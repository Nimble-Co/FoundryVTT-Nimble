import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CoreHooks } from '../../../tests/fixtures/coreHooks.js';
import { placeOf, standInScene } from '../../../tests/fixtures/standInScene.js';
import {
	type StandInCreature,
	standInCreature,
	standInOwl,
} from '../../../tests/fixtures/transformation.js';
import { startTransformation } from '../../utils/transformation/startTransformation.js';
import { registerFormTokenSizes } from '../formTokenSizes.js';

describe('a Form that starts, ends or changes by any path', () => {
	let hooks: CoreHooks;
	const baseGame = game;

	beforeEach(() => {
		hooks = new CoreHooks();
		vi.stubGlobal('Hooks', hooks);
		vi.stubGlobal('game', { ...baseGame, user: { id: 'me' } });
		registerFormTokenSizes();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	/** An actor whose token is Tiny, as an Owl. */
	async function owl() {
		const tessa = standInCreature();
		const scene = standInScene();
		const token = scene.place(tessa, { x: 300, y: 500 });
		const creature = standInOwl({ token: { width: 0.5, height: 0.5, depth: 0.5 } });
		await startTransformation(tessa, { creature });
		return { tessa, scene, token };
	}

	/** As core does for each client: first the actor has the change, then the hook runs. */
	function remove(actor: StandInCreature, userId: string) {
		const [effect] = actor.effects.splice(0);
		hooks.call('deleteActiveEffect', { ...effect, parent: actor }, {}, userId);
	}

	it('gives its tokens their own size, when the user deletes its effect', async () => {
		const { tessa, token } = await owl();

		remove(tessa, 'me');

		await vi.waitFor(() => expect(placeOf(token)).toEqual({ x: 300, y: 500, width: 1, height: 1 }));
	});

	it('gives its tokens their own size, when the user turns its effect off', async () => {
		const { tessa, token } = await owl();

		tessa.effects[0].active = false;
		hooks.call('updateActiveEffect', { ...tessa.effects[0], parent: tessa }, {}, {}, 'me');

		await vi.waitFor(() => expect(placeOf(token)).toEqual({ x: 300, y: 500, width: 1, height: 1 }));
	});

	it('is the work of one client, the one of the user who made the change', async () => {
		const { tessa, scene } = await owl();

		remove(tessa, 'another user');

		await new Promise((later) => setTimeout(later, 20));
		expect(scene.writes).toHaveLength(1);
	});

	it('writes a size once, also when the start waits for it', async () => {
		const tessa = standInCreature();
		const scene = standInScene();
		scene.place(tessa);
		const create = tessa.createEmbeddedDocuments;
		tessa.createEmbeddedDocuments = async (type, data) => {
			const made = await create(type, data);
			hooks.call('createActiveEffect', { ...tessa.effects[0], parent: tessa }, {}, 'me');
			return made;
		};

		await startTransformation(tessa, { creature: standInOwl({ token: { width: 2, height: 2 } }) });

		expect(scene.writes).toHaveLength(1);
	});
});
