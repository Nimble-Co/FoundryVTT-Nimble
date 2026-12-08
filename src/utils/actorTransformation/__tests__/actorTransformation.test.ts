import { describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import {
	type StandInCreature,
	standInCreature,
	standInOwl,
} from '../../../../tests/fixtures/actorTransformation.js';
import { placeOf, standInScene } from '../../../../tests/fixtures/standInScene.js';
import { actorTransformationRefusal } from '../actorTransformationRefusal.js';
import { ACTOR_TRANSFORM_PART_FLAG } from '../actorTransformPart.js';
import { currentActorTransform } from '../currentActorTransform.js';
import { endActorTransformation, repairActorTransformation } from '../endActorTransformation.js';
import { startActorTransformation } from '../startActorTransformation.js';

/** The data that makes an item or an effect a part of the Form with this effect id. */
const partOf = (formId: string) => ({
	flags: { [SYSTEM_ID]: { [ACTOR_TRANSFORM_PART_FLAG]: formId } },
});

const names = (documents: Record<string, unknown>[]) => documents.map(({ name }) => name);

/** A hero in the Form of a Tiny Owl with a Bite and a Pounce, and with a Rope and a blessing of her own. */
async function tinyOwl() {
	const tessa = standInCreature();
	const scene = standInScene();
	const token = scene.place(tessa, { x: 300, y: 500 });
	await tessa.createEmbeddedDocuments('ActiveEffect', [
		{ name: 'Blessed', system: { changes: [], form: null } },
	]);
	await tessa.createEmbeddedDocuments('Item', [{ name: 'Rope' }]);
	const owl = standInOwl({ token: { width: 0.5, height: 0.5, depth: 0.5 } });
	await startActorTransformation(tessa, { creature: owl });
	const form = partOf(currentActorTransform(tessa)!.effectId);
	await tessa.createEmbeddedDocuments('ActiveEffect', [
		{ name: 'Pounce', ...form, system: { changes: [], form: null } },
	]);
	await tessa.createEmbeddedDocuments('Item', [{ name: 'Bite', ...form }]);
	return { tessa, scene, token };
}

type Scene = ReturnType<typeof standInScene>;

/** The connection is lost after `count` writes: a later write changes nothing and fails. */
function loseConnectionAfter(count: number, actor: StandInCreature, scene: Scene) {
	const writes = { actor: actor.deleteEmbeddedDocuments, scene: scene.updateEmbeddedDocuments };
	let done = 0;
	const lost = <Write extends (...args: never[]) => Promise<unknown>>(write: Write) =>
		(async (...args: Parameters<Write>) => {
			if (done++ >= count) throw new Error('The connection is lost.');
			return write(...args);
		}) as Write;
	actor.deleteEmbeddedDocuments = lost(writes.actor);
	scene.updateEmbeddedDocuments = lost(writes.scene);
	return function reconnect() {
		actor.deleteEmbeddedDocuments = writes.actor;
		scene.updateEmbeddedDocuments = writes.scene;
	};
}

describe('start a Transformation', () => {
	it('gives the portrait, the art and the ring of the creature', async () => {
		const tessa = standInCreature();

		await startActorTransformation(tessa, { creature: standInOwl() });

		expect(tessa.look()).toEqual({ name: 'Tessa', img: 'portraits/owl.webp' });
		expect(tessa.tokenLook()).toMatchObject({
			texture: {
				src: 'tokens/owl.webp',
				scaleX: 0.5,
				scaleY: 0.5,
				tint: '#cccccc',
			},
			ring: {
				enabled: false,
				colors: { ring: null, background: null },
				effects: 4,
				subject: { scale: 1.5, texture: null },
			},
		});
	});

	it('puts everything back through the same end when a step fails', async () => {
		const tessa = standInCreature();
		const scene = standInScene();
		const token = scene.place(tessa, { x: 300, y: 500 });
		const write = scene.updateEmbeddedDocuments;
		scene.updateEmbeddedDocuments = async () => {
			scene.updateEmbeddedDocuments = write;
			throw new Error('A module stopped the update.');
		};
		const owl = standInOwl({ token: { width: 0.5, height: 0.5, depth: 0.5 } });

		vi.spyOn(console, 'error').mockImplementation(() => undefined);

		expect(await startActorTransformation(tessa, { creature: owl })).toBe('notStarted');

		expect([tessa.effects, tessa.look()]).toEqual([
			[],
			{ name: 'Tessa', img: 'portraits/tessa.webp' },
		]);
		expect([placeOf(token), token._source.flags]).toEqual([
			{ x: 300, y: 500, width: 1, height: 1 },
			{},
		]);
	});
});

const OWL_EYES = {
	sight: {
		enabled: true,
		range: 60,
		angle: 270,
		visionMode: 'darkvision',
		color: '#88ccff',
		attenuation: 0.3,
		brightness: 0.4,
		saturation: -1,
		contrast: 0.2,
	},
	detectionModes: { seeInvisibility: { enabled: true, range: 10 } },
};

describe('a change of form', () => {
	it('sizes the token once, from the old form to the new one, with no step between', async () => {
		const tessa = standInCreature();
		const scene = standInScene();
		const token = scene.place(tessa, { x: 300, y: 500 });
		await startActorTransformation(tessa, {
			creature: standInOwl({ token: { width: 2, height: 2, depth: 2 } }),
		});
		const before = scene.writes.length;

		await startActorTransformation(tessa, {
			creature: standInOwl({ name: 'Rat', token: { width: 0.5, height: 0.5, depth: 0.5 } }),
			change: true,
		});

		const sizes = scene.writes
			.slice(before)
			.flatMap(({ options }) => Object.values(options.movement ?? {}))
			.map(({ waypoints }) => waypoints.at(-1)?.width);
		expect(sizes).toEqual([0.5]);
		expect(placeOf(token)).toMatchObject({ width: 0.5, height: 0.5 });
	});
});

describe('the look of a Form', () => {
	it('keeps the name, vision and light of the actor, and what the GM sees on its token', async () => {
		const tessa = standInCreature();
		const before = tessa.tokenLook();

		await startActorTransformation(tessa, {
			creature: standInOwl({ token: { ...OWL_EYES, light: { dim: 20 } } }),
		});

		const { name, sight, detectionModes, light, ...rest } = tessa.tokenLook();
		expect({ name, sight, detectionModes, light }).toEqual({
			name: before.name,
			sight: before.sight,
			detectionModes: before.detectionModes,
			light: before.light,
		});
		expect(rest).toMatchObject({ disposition: 1, displayName: 20, displayBars: 40 });
	});

	it.each([
		['own', 'Tessa', 'Tessa'],
		['form', 'Owl', 'Owl'],
		['both', 'Tessa (Owl)', 'Tessa (Owl)'],
	] as const)('has the name of the choice %s', async (name, actorName, tokenName) => {
		const tessa = standInCreature();

		await startActorTransformation(tessa, { creature: standInOwl(), look: { name } });

		expect(tessa.look().name).toBe(actorName);
		expect(tessa.tokenLook().name).toBe(tokenName);
	});

	it('adds the name of the form to the name of each token', async () => {
		const goblin = standInCreature({ name: 'Goblin', type: 'minion' });

		await startActorTransformation(goblin, { creature: standInOwl(), look: { name: 'both' } });

		expect(goblin.tokenLook({ name: 'Goblin 3' }).name).toBe('Goblin 3 (Owl)');
	});

	it('can keep the art, the ring and the portrait of the actor', async () => {
		const tessa = standInCreature();
		const before = tessa.tokenLook();

		await startActorTransformation(tessa, {
			creature: standInOwl(),
			look: { art: 'own', name: 'form' },
		});

		expect(tessa.look()).toEqual({ name: 'Owl', img: 'portraits/tessa.webp' });
		expect(tessa.tokenLook()).toEqual({ ...before, name: 'Owl' });
	});

	it('can have the vision of the creature, with the ways to see that core adds to it', async () => {
		const tessa = standInCreature({
			token: { detectionModes: { feelTremor: { enabled: true, range: 5 } } },
		});

		await startActorTransformation(tessa, {
			creature: standInOwl({ token: OWL_EYES }),
			look: { vision: 'form' },
		});

		expect(tessa.tokenLook()).toMatchObject({ sight: OWL_EYES.sight });
		expect(tessa.tokenLook().detectionModes).toEqual({
			lightPerception: { enabled: true, range: null },
			basicSight: { enabled: true, range: 60 },
			seeInvisibility: { enabled: true, range: 10 },
		});
	});

	it('sets the vision mode first, because core then sets the values of that mode', async () => {
		const tessa = standInCreature();

		await startActorTransformation(tessa, {
			creature: standInOwl({ token: OWL_EYES }),
			look: { vision: 'form' },
		});

		const sight = tessa.effects[0].system.changes
			.map(({ key }) => key)
			.filter((key) => key.startsWith('token.sight.'));
		expect(sight[0]).toBe('token.sight.visionMode');
		expect(new Set(sight).size).toBe(9);
	});

	it('never takes the sight of the actor, when the creature has no vision to give', async () => {
		const tessa = standInCreature();
		const before = tessa.tokenLook();

		await startActorTransformation(tessa, {
			creature: standInOwl({ token: { sight: { enabled: false } } }),
			look: { vision: 'form' },
		});

		const { sight, detectionModes } = tessa.tokenLook();
		expect({ sight, detectionModes }).toEqual({
			sight: before.sight,
			detectionModes: before.detectionModes,
		});
	});

	it('can have the light of the creature', async () => {
		const tessa = standInCreature();
		const light = {
			color: null,
			dim: 30,
			bright: 15,
			animation: { type: null, speed: 3, intensity: 2, reverse: true },
			darkness: { min: 0.2, max: 0.9 },
		};

		await startActorTransformation(tessa, {
			creature: standInOwl({ token: { light } }),
			look: { light: 'form' },
		});

		expect(tessa.tokenLook().light).toMatchObject(light);
	});

	it('keeps an @ in a name or a path', async () => {
		const tessa = standInCreature();

		await startActorTransformation(tessa, {
			creature: standInOwl({
				name: 'Owl@Night',
				img: 'portraits/owl@2x.webp',
				token: { texture: { src: 'https://cdn.example/@art/owl.webp' } },
			}),
			look: { name: 'both' },
		});

		expect(tessa.look()).toEqual({ name: 'Tessa (Owl@Night)', img: 'portraits/owl@2x.webp' });
		expect(tessa.tokenLook()).toMatchObject({
			name: 'Tessa (Owl@Night)',
			texture: { src: 'https://cdn.example/@art/owl.webp' },
		});
	});

	it('does not change when the creature changes or is gone', async () => {
		const tessa = standInCreature();
		const owl = standInOwl();
		await startActorTransformation(tessa, { creature: owl, look: { name: 'form' } });

		owl.source.name = 'Bat';
		owl.source.img = 'portraits/bat.webp';
		(owl.token.texture as Record<string, unknown>).src = 'tokens/bat.webp';

		expect(tessa.look()).toEqual({ name: 'Owl', img: 'portraits/owl.webp' });
		expect(tessa.tokenLook()).toMatchObject({ texture: { src: 'tokens/owl.webp' } });
		expect(currentActorTransform(tessa)?.name).toBe('Owl');
	});

	it('is the normal form of a creature that is itself transformed', async () => {
		const owl = standInOwl();
		await startActorTransformation(owl, {
			creature: standInCreature({ name: 'Worg', img: 'portraits/worg.webp' }),
			look: { name: 'form' },
		});
		const tessa = standInCreature();

		await startActorTransformation(tessa, { creature: owl, look: { name: 'form' } });

		expect(tessa.look()).toEqual({ name: 'Owl', img: 'portraits/owl.webp' });
	});
});

describe('end a Transformation', () => {
	it('gives back the look of the actor and of its token, with what changed in play', async () => {
		const tessa = standInCreature();
		const token = tessa.tokenLook();
		await startActorTransformation(tessa, { creature: standInOwl() });
		tessa.source.img = 'portraits/tessa-new.webp';

		await endActorTransformation(tessa);

		expect(tessa.look()).toEqual({ name: 'Tessa', img: 'portraits/tessa-new.webp' });
		expect(tessa.tokenLook()).toEqual(token);
		expect(tessa.effects).toEqual([]);
	});

	it('leaves the other effects of the actor', async () => {
		const tessa = standInCreature();
		await tessa.createEmbeddedDocuments('ActiveEffect', [
			{ name: 'Blessed', system: { changes: [], form: null } },
		]);
		await startActorTransformation(tessa, { creature: standInOwl() });

		await endActorTransformation(tessa);

		expect(tessa.effects.map((effect) => effect.name)).toEqual(['Blessed']);
	});

	it('removes the effects and items of the Form, and leaves the others', async () => {
		const tessa = standInCreature();
		await startActorTransformation(tessa, { creature: standInOwl() });
		const form = partOf(currentActorTransform(tessa)!.effectId);
		await tessa.createEmbeddedDocuments('ActiveEffect', [
			{ name: 'Pounce', ...form, system: { changes: [], form: null } },
			{ name: 'Blessed', system: { changes: [], form: null } },
		]);
		await tessa.createEmbeddedDocuments('Item', [
			{ name: 'Bite', ...form },
			{ name: 'Rope received in the Form' },
		]);

		await endActorTransformation(tessa);

		expect(names(tessa.effects)).toEqual(['Blessed']);
		expect(names(tessa.items)).toEqual(['Rope received in the Form']);
	});

	it('ends once, when two ends come together', async () => {
		const { tessa, scene } = await tinyOwl();
		const deletes = vi.spyOn(tessa, 'deleteEmbeddedDocuments');
		scene.writes.length = 0;

		await Promise.all([
			endActorTransformation(tessa),
			endActorTransformation(tessa),
			repairActorTransformation(tessa),
		]);

		expect(deletes.mock.calls.map(([type]) => type)).toEqual(['ActiveEffect', 'Item']);
		expect(scene.writes).toHaveLength(1);
	});

	it('changes nothing more when it runs again', async () => {
		const { tessa, scene } = await tinyOwl();
		await endActorTransformation(tessa);
		const deletes = vi.spyOn(tessa, 'deleteEmbeddedDocuments');
		scene.writes.length = 0;

		await endActorTransformation(tessa);
		await repairActorTransformation(tessa);

		expect([deletes.mock.calls, scene.writes]).toEqual([[], []]);
	});

	it('changes nothing when the actor is not transformed', async () => {
		const tessa = standInCreature();

		await endActorTransformation(tessa);

		expect(tessa.look()).toEqual({ name: 'Tessa', img: 'portraits/tessa.webp' });
	});
});

describe('an end that is not finished', () => {
	it.each([
		['is off', { disabled: true }],
		['has expired', { duration: { expired: true } }],
	])('ends a Form whose effect %s, and removes the effect', async (_state, change) => {
		const tessa = standInCreature();
		await startActorTransformation(tessa, { creature: standInOwl() });
		const form = currentActorTransform(tessa)!.effectId;
		await tessa.createEmbeddedDocuments('Item', [{ name: 'Bite', ...partOf(form) }]);
		await tessa.updateEmbeddedDocuments('ActiveEffect', [{ _id: form, ...change }]);

		await repairActorTransformation(tessa);

		expect([tessa.effects, tessa.items]).toEqual([[], []]);
	});

	it('removes the parts of a Form whose effect is gone, and leaves the other items and effects', async () => {
		const tessa = standInCreature();
		await startActorTransformation(tessa, { creature: standInOwl() });
		const form = currentActorTransform(tessa)!.effectId;
		await tessa.createEmbeddedDocuments('ActiveEffect', [
			{ name: 'Pounce', ...partOf(form), system: { changes: [], form: null } },
			{ name: 'Blessed', system: { changes: [], form: null } },
		]);
		await tessa.createEmbeddedDocuments('Item', [
			{ name: 'Bite', ...partOf(form) },
			{ name: 'Rope' },
		]);
		await tessa.deleteEmbeddedDocuments('ActiveEffect', [form]);

		await repairActorTransformation(tessa);

		expect(names(tessa.effects)).toEqual(['Blessed']);
		expect(names(tessa.items)).toEqual(['Rope']);
	});

	it.each([
		['the effects', 1],
		['the items', 2],
	])('finishes an end that stopped after the removal of %s', async (_write, count) => {
		const { tessa, scene, token } = await tinyOwl();
		const reconnect = loseConnectionAfter(count, tessa, scene);
		await expect(endActorTransformation(tessa)).rejects.toThrow('The connection is lost.');
		reconnect();

		await repairActorTransformation(tessa);

		expect([names(tessa.effects), names(tessa.items)]).toEqual([['Blessed'], ['Rope']]);
		expect(placeOf(token)).toEqual({ x: 300, y: 500, width: 1, height: 1 });
		expect(token._source.flags).toEqual({});
	});

	it('finishes an end that stopped before a new start', async () => {
		const { tessa, scene, token } = await tinyOwl();
		const reconnect = loseConnectionAfter(1, tessa, scene);
		await expect(endActorTransformation(tessa)).rejects.toThrow('The connection is lost.');
		reconnect();

		await startActorTransformation(tessa, { creature: standInOwl({ name: 'Bat' }) });

		expect([currentActorTransform(tessa)?.name, names(tessa.items)]).toEqual(['Bat', ['Rope']]);
		expect(placeOf(token)).toEqual({ x: 300, y: 500, width: 1, height: 1 });
	});

	it('writes nothing when a start is refused, also with a part that is left', async () => {
		const tessa = standInCreature();
		await startActorTransformation(tessa, { creature: standInOwl() });
		await tessa.createEmbeddedDocuments('Item', [{ name: 'Bite', ...partOf('goneForm') }]);
		const deletes = vi.spyOn(tessa, 'deleteEmbeddedDocuments');

		const refusal = await startActorTransformation(tessa, {
			creature: standInOwl({ name: 'Bat' }),
		});

		expect([refusal, deletes.mock.calls, names(tessa.items)]).toEqual([
			'alreadyTransformed',
			[],
			['Bite'],
		]);
	});

	it('leaves the parts of the Form that is on', async () => {
		const tessa = standInCreature();
		await startActorTransformation(tessa, { creature: standInOwl() });
		const form = currentActorTransform(tessa)!.effectId;
		await tessa.createEmbeddedDocuments('Item', [{ name: 'Bite', ...partOf(form) }]);

		await repairActorTransformation(tessa);

		expect([currentActorTransform(tessa)?.name, names(tessa.items)]).toEqual(['Owl', ['Bite']]);
	});
});

describe('the current Form', () => {
	it('is the creature that the actor is now, until the Form ends', async () => {
		const tessa = standInCreature();
		expect(currentActorTransform(tessa)).toBeNull();

		await startActorTransformation(tessa, { creature: standInOwl() });
		expect(currentActorTransform(tessa)?.name).toBe('Owl');

		await endActorTransformation(tessa);
		expect(currentActorTransform(tessa)).toBeNull();
	});

	it('is gone when its effect is deleted', async () => {
		const tessa = standInCreature();
		await startActorTransformation(tessa, { creature: standInOwl() });

		await tessa.deleteEmbeddedDocuments('ActiveEffect', [tessa.effects[0].id]);

		expect(currentActorTransform(tessa)).toBeNull();
		expect(tessa.look()).toEqual({ name: 'Tessa', img: 'portraits/tessa.webp' });
	});

	it('is not a Form whose effect does not apply', async () => {
		const tessa = standInCreature();
		await startActorTransformation(tessa, { creature: standInOwl() });

		tessa.effects[0].active = false;

		expect(currentActorTransform(tessa)).toBeNull();
	});
});

describe('check if an actor can transform', () => {
	const partyInventory = () => standInCreature({ name: 'Party Inventory', type: 'partyInventory' });

	it.each(['character', 'npc', 'minion', 'soloMonster'])('lets a %s transform', (type) => {
		expect(actorTransformationRefusal(standInCreature({ type }), standInOwl())).toBeNull();
	});

	it.each([
		['the Party Inventory', partyInventory(), standInOwl(), 'notACreature'],
		['anyone into the Party Inventory', standInCreature(), partyInventory(), 'notACreature'],
	])('does not transform %s', async (_case, actor, creature, refusal) => {
		expect(actorTransformationRefusal(actor, creature)).toBe(refusal);

		expect(await startActorTransformation(actor, { creature })).toBe(refusal);

		expect(actor.effects).toEqual([]);
	});

	it('does not start a second Form, and the first one stays', async () => {
		const tessa = standInCreature();
		expect(await startActorTransformation(tessa, { creature: standInOwl() })).toBeNull();
		const worg = standInCreature({ name: 'Worg', img: 'portraits/worg.webp', type: 'npc' });

		expect(actorTransformationRefusal(tessa, worg)).toBe('alreadyTransformed');
		expect(await startActorTransformation(tessa, { creature: worg })).toBe('alreadyTransformed');

		expect(currentActorTransform(tessa)?.name).toBe('Owl');
		expect(tessa.effects).toHaveLength(1);
	});

	it('refuses the second of two starts that come together', async () => {
		const tessa = standInCreature();

		const starts = await Promise.all([
			startActorTransformation(tessa, { creature: standInOwl() }),
			startActorTransformation(tessa, { creature: standInOwl({ name: 'Bat' }) }),
		]);

		expect(starts).toEqual([null, 'alreadyTransformed']);
		expect(tessa.effects).toHaveLength(1);
	});

	it('changes nothing in the game', () => {
		const tessa = standInCreature();
		const owl = standInOwl();

		actorTransformationRefusal(tessa, owl);

		expect([tessa.effects, owl.effects]).toEqual([[], []]);
	});
});
