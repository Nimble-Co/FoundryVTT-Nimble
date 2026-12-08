import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import {
	type StandInCreature,
	standInCreature,
	standInOwl,
} from '../../../tests/fixtures/actorTransformation.js';
import { CoreHooks } from '../../../tests/fixtures/coreHooks.js';
import { placeOf, standInScene } from '../../../tests/fixtures/standInScene.js';
import { ACTOR_TRANSFORM_END_HOST_OPTION } from '../../utils/actorTransformation/actorTransformEndings.js';
import { ACTOR_TRANSFORM_PART_FLAG } from '../../utils/actorTransformation/actorTransformPart.js';
import { currentActorTransform } from '../../utils/actorTransformation/currentActorTransform.js';
import { startActorTransformation } from '../../utils/actorTransformation/startActorTransformation.js';
import { registerActorTransformationHooks } from '../actorTransformationHooks.js';

describe('a Form that starts, ends or changes by any path', () => {
	let hooks: CoreHooks;
	const baseGame = game;

	beforeEach(() => {
		hooks = new CoreHooks();
		vi.stubGlobal('Hooks', hooks);
		vi.stubGlobal('game', { ...baseGame, user: { id: 'me' } });
		registerActorTransformationHooks();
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
		await startActorTransformation(tessa, { creature });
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

	/** As core: the actor has the change, then the hook runs. */
	async function change(actor: StandInCreature, changes: object, userId = 'me') {
		const [{ id }] = actor.effects;
		await actor.updateEmbeddedDocuments('ActiveEffect', [{ _id: id, ...changes }]);
		hooks.call('updateActiveEffect', { ...actor.effects[0], parent: actor }, changes, {}, userId);
	}

	/** A Bite that belongs to the Form, and a Rope of the actor's own. */
	async function withItems(actor: StandInCreature) {
		const form = currentActorTransform(actor)!.effectId;
		await actor.createEmbeddedDocuments('Item', [
			{ name: 'Bite', flags: { [SYSTEM_ID]: { [ACTOR_TRANSFORM_PART_FLAG]: form } } },
			{ name: 'Rope' },
		]);
	}
	const names = (documents: { name: string }[]) => documents.map(({ name }) => name);

	it('ends the same way, when the user deletes its effect', async () => {
		const { tessa, token } = await owl();
		await withItems(tessa);

		remove(tessa, 'me');

		await vi.waitFor(() => expect(placeOf(token)).toEqual({ x: 300, y: 500, width: 1, height: 1 }));
		expect(names(tessa.items)).toEqual(['Rope']);
	});

	it.each([
		['turns its effect off', { disabled: true }],
		['makes its effect expire', { duration: { expired: true } }],
	])('ends, and its effect goes, when the user %s', async (_way, changes) => {
		const { tessa, token } = await owl();
		await withItems(tessa);

		await change(tessa, changes);

		await vi.waitFor(() => expect(tessa.effects).toEqual([]));
		await vi.waitFor(() => expect(placeOf(token)).toEqual({ x: 300, y: 500, width: 1, height: 1 }));
		expect(names(tessa.items)).toEqual(['Rope']);
	});

	it('ends a Form whose effect is made off', async () => {
		const tessa = standInCreature();
		await tessa.createEmbeddedDocuments('ActiveEffect', [
			{ name: 'Owl', disabled: true, system: { changes: [], form: { creature: { name: 'Owl' } } } },
		]);

		hooks.call('createActiveEffect', { ...tessa.effects[0], parent: tessa }, {}, 'me');

		await vi.waitFor(() => expect(tessa.effects).toEqual([]));
	});

	describe('the rules that the end reaches', () => {
		const fromActorTransform = { label: 'fromForm', test: () => true };
		async function owlWithRule() {
			const made = await owl();
			Object.defineProperty(made.tessa, 'rules', {
				get: () => (currentActorTransform(made.tessa) ? [fromActorTransform] : []),
			});
			Object.assign(hooks, { callAll: vi.fn() });
			return made;
		}
		const sent = () =>
			vi
				.mocked((hooks as unknown as { callAll: (...args: unknown[]) => void }).callAll)
				.mock.calls.map(([, payload]) => {
					const { events, rules, host } = payload as {
						events: string[];
						rules: { label: string }[];
						host: unknown;
					};
					return { events, rules: rules.map(({ label }) => label), host };
				});

		it('are read before core deletes the effect, with the card that the delete names', async () => {
			const { tessa } = await owlWithRule();
			const host = { cardId: 'ended1' };

			hooks.call(
				'preDeleteActiveEffect',
				{ ...tessa.effects[0], parent: tessa },
				{ [ACTOR_TRANSFORM_END_HOST_OPTION]: host },
				'me',
			);
			remove(tessa, 'me');

			await vi.waitFor(() =>
				expect(sent()).toEqual([{ events: ['onReturnToNormal'], rules: ['fromForm'], host }]),
			);
		});

		it('are read before the Off switch turns the Form off', async () => {
			const { tessa } = await owlWithRule();

			hooks.call(
				'preUpdateActiveEffect',
				{ ...tessa.effects[0], parent: tessa },
				{ disabled: true },
				{},
				'me',
			);
			await change(tessa, { disabled: true });

			await vi.waitFor(() =>
				expect(sent().map(({ events, rules }) => [events, rules])).toEqual([
					[['onReturnToNormal'], ['fromForm']],
				]),
			);
		});
	});

	it('leaves an effect that another user turns off to that user', async () => {
		const { tessa } = await owl();

		await change(tessa, { disabled: true }, 'another user');

		await new Promise((later) => setTimeout(later, 20));
		expect(tessa.effects).toHaveLength(1);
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

		await startActorTransformation(tessa, {
			creature: standInOwl({ token: { width: 2, height: 2 } }),
		});

		expect(scene.writes).toHaveLength(1);
	});

	describe('when the world is ready', () => {
		/** An actor whose end stopped after its effect went: its Bite is left. */
		async function stopped(name: string, isOwner: boolean) {
			const actor = standInCreature({ name });
			await startActorTransformation(actor, { creature: standInOwl() });
			await withItems(actor);
			await actor.deleteEmbeddedDocuments('ActiveEffect', [actor.effects[0].id]);
			return Object.assign(actor, { isOwner });
		}

		function ready(user: object, actors: object[], scenes: object[] = []) {
			vi.stubGlobal('game', { ...baseGame, user: { id: 'me', ...user }, actors, scenes });
			hooks.call('ready');
		}

		it('finishes each end that is left on an actor of the player', async () => {
			const mine = await stopped('Tessa', true);
			const theirs = await stopped('Bo', false);

			ready({ isGM: false }, [mine, theirs]);

			await vi.waitFor(() => expect(names(mine.items)).toEqual(['Rope']));
			expect(names(theirs.items)).toEqual(['Bite', 'Rope']);
		});

		it('finishes each end that is left on any actor for the GM, also on an unlinked token', async () => {
			const tessa = await stopped('Tessa', false);
			const worg = await stopped('Worg', false);

			ready({ isGM: true }, [tessa], [{ tokens: [{ actorLink: false, actor: worg }] }]);

			await vi.waitFor(() => expect(names(worg.items)).toEqual(['Rope']));
			expect(names(tessa.items)).toEqual(['Rope']);
		});
	});
});
