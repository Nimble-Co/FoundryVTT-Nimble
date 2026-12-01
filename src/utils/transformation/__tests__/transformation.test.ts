import { describe, expect, it } from 'vitest';
import { standInCreature, standInOwl } from '../../../../tests/fixtures/transformation.js';
import { currentForm } from '../currentForm.js';
import { endTransformation } from '../endTransformation.js';
import { startTransformation } from '../startTransformation.js';
import { transformationRefusal } from '../transformationRefusal.js';

describe('start a Transformation', () => {
	it('gives the portrait, the art and the ring of the creature', async () => {
		const tessa = standInCreature();

		await startTransformation(tessa, { creature: standInOwl() });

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

describe('the look of a Form', () => {
	it('keeps the name, vision and light of the actor, and what the GM sees on its token', async () => {
		const tessa = standInCreature();
		const before = tessa.tokenLook();

		await startTransformation(tessa, {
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

		await startTransformation(tessa, { creature: standInOwl(), look: { name } });

		expect(tessa.look().name).toBe(actorName);
		expect(tessa.tokenLook().name).toBe(tokenName);
	});

	it('adds the name of the form to the name of each token', async () => {
		const goblin = standInCreature({ name: 'Goblin', type: 'minion' });

		await startTransformation(goblin, { creature: standInOwl(), look: { name: 'both' } });

		expect(goblin.tokenLook({ name: 'Goblin 3' }).name).toBe('Goblin 3 (Owl)');
	});

	it('can keep the art, the ring and the portrait of the actor', async () => {
		const tessa = standInCreature();
		const before = tessa.tokenLook();

		await startTransformation(tessa, {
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

		await startTransformation(tessa, {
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

		await startTransformation(tessa, {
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

		await startTransformation(tessa, {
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

		await startTransformation(tessa, {
			creature: standInOwl({ token: { light } }),
			look: { light: 'form' },
		});

		expect(tessa.tokenLook().light).toMatchObject(light);
	});

	it('keeps an @ in a name or a path', async () => {
		const tessa = standInCreature();

		await startTransformation(tessa, {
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
		await startTransformation(tessa, { creature: owl, look: { name: 'form' } });

		owl.source.name = 'Bat';
		owl.source.img = 'portraits/bat.webp';
		(owl.token.texture as Record<string, unknown>).src = 'tokens/bat.webp';

		expect(tessa.look()).toEqual({ name: 'Owl', img: 'portraits/owl.webp' });
		expect(tessa.tokenLook()).toMatchObject({ texture: { src: 'tokens/owl.webp' } });
		expect(currentForm(tessa)?.name).toBe('Owl');
	});

	it('is the normal form of a creature that is itself transformed', async () => {
		const owl = standInOwl();
		await startTransformation(owl, {
			creature: standInCreature({ name: 'Worg', img: 'portraits/worg.webp' }),
			look: { name: 'form' },
		});
		const tessa = standInCreature();

		await startTransformation(tessa, { creature: owl, look: { name: 'form' } });

		expect(tessa.look()).toEqual({ name: 'Owl', img: 'portraits/owl.webp' });
	});
});

describe('end a Transformation', () => {
	it('gives back the look of the actor and of its token, with what changed in play', async () => {
		const tessa = standInCreature();
		const token = tessa.tokenLook();
		await startTransformation(tessa, { creature: standInOwl() });
		tessa.source.img = 'portraits/tessa-new.webp';

		await endTransformation(tessa);

		expect(tessa.look()).toEqual({ name: 'Tessa', img: 'portraits/tessa-new.webp' });
		expect(tessa.tokenLook()).toEqual(token);
		expect(tessa.effects).toEqual([]);
	});

	it('leaves the other effects of the actor', async () => {
		const tessa = standInCreature();
		await tessa.createEmbeddedDocuments('ActiveEffect', [
			{ name: 'Blessed', system: { changes: [], form: null } },
		]);
		await startTransformation(tessa, { creature: standInOwl() });

		await endTransformation(tessa);

		expect(tessa.effects.map((effect) => effect.name)).toEqual(['Blessed']);
	});

	it('changes nothing when the actor is not transformed', async () => {
		const tessa = standInCreature();

		await endTransformation(tessa);

		expect(tessa.look()).toEqual({ name: 'Tessa', img: 'portraits/tessa.webp' });
	});
});

describe('the current Form', () => {
	it('is the creature that the actor is now, until the Form ends', async () => {
		const tessa = standInCreature();
		expect(currentForm(tessa)).toBeNull();

		await startTransformation(tessa, { creature: standInOwl() });
		expect(currentForm(tessa)?.name).toBe('Owl');

		await endTransformation(tessa);
		expect(currentForm(tessa)).toBeNull();
	});

	it('is gone when its effect is deleted', async () => {
		const tessa = standInCreature();
		await startTransformation(tessa, { creature: standInOwl() });

		await tessa.deleteEmbeddedDocuments('ActiveEffect', [tessa.effects[0].id]);

		expect(currentForm(tessa)).toBeNull();
		expect(tessa.look()).toEqual({ name: 'Tessa', img: 'portraits/tessa.webp' });
	});

	it('is not a Form whose effect does not apply', async () => {
		const tessa = standInCreature();
		await startTransformation(tessa, { creature: standInOwl() });

		tessa.effects[0].active = false;

		expect(currentForm(tessa)).toBeNull();
	});
});

describe('check if an actor can transform', () => {
	const partyInventory = () => standInCreature({ name: 'Party Inventory', type: 'partyInventory' });

	it.each(['character', 'npc', 'minion', 'soloMonster'])('lets a %s transform', (type) => {
		expect(transformationRefusal(standInCreature({ type }), standInOwl())).toBeNull();
	});

	it.each([
		['the Party Inventory', partyInventory(), standInOwl(), 'notACreature'],
		['anyone into the Party Inventory', standInCreature(), partyInventory(), 'notACreature'],
	])('does not transform %s', async (_case, actor, creature, refusal) => {
		expect(transformationRefusal(actor, creature)).toBe(refusal);

		expect(await startTransformation(actor, { creature })).toBe(refusal);

		expect(actor.effects).toEqual([]);
	});

	it('does not start a second Form, and the first one stays', async () => {
		const tessa = standInCreature();
		expect(await startTransformation(tessa, { creature: standInOwl() })).toBeNull();
		const worg = standInCreature({ name: 'Worg', img: 'portraits/worg.webp', type: 'npc' });

		expect(transformationRefusal(tessa, worg)).toBe('alreadyTransformed');
		expect(await startTransformation(tessa, { creature: worg })).toBe('alreadyTransformed');

		expect(currentForm(tessa)?.name).toBe('Owl');
		expect(tessa.effects).toHaveLength(1);
	});

	it('refuses the second of two starts that come together', async () => {
		const tessa = standInCreature();

		const starts = await Promise.all([
			startTransformation(tessa, { creature: standInOwl() }),
			startTransformation(tessa, { creature: standInOwl({ name: 'Bat' }) }),
		]);

		expect(starts).toEqual([null, 'alreadyTransformed']);
		expect(tessa.effects).toHaveLength(1);
	});

	it('changes nothing in the game', () => {
		const tessa = standInCreature();
		const owl = standInOwl();

		transformationRefusal(tessa, owl);

		expect([tessa.effects, owl.effects]).toEqual([[], []]);
	});
});
