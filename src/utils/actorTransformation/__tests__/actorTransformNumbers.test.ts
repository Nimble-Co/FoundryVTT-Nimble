import { describe, expect, it } from 'vitest';
import {
	type StandInCreature,
	standInCreature,
	standInOwl,
} from '../../../../tests/fixtures/actorTransformation.js';
import { standInScene } from '../../../../tests/fixtures/standInScene.js';
import { actorArmorType } from '../../actor/actorArmorType.js';
import { endActorTransformation } from '../endActorTransformation.js';
import { startActorTransformation } from '../startActorTransformation.js';

const save = (mod: number, defaultRollMode = 0) => ({ bonus: 0, mod, defaultRollMode });
const monsterSave = (bonus: number, defaultRollMode = 0) => ({
	bonus,
	mod: bonus,
	defaultRollMode,
});

/** A hero with Leather armor (3) and a Shield (+2), a Speed bonus, and a resistance. */
function tessa() {
	return standInCreature({
		system: {
			abilities: { dexterity: { mod: 2 } },
			resources: { mana: { current: 7, value: 7, max: 12 } },
			attributes: {
				armor: {
					value: 5,
					hint: 'Leather + Shield',
					components: [
						{ mode: 'override', priority: 1, source: 'Leather', value: 3 },
						{ mode: 'add', priority: 1, source: 'Shield', value: 2 },
					],
				},
				movement: { walk: 7, fly: 0, swim: 0, climb: 0, burrow: 0 },
				damageResistances: ['fire'],
				damageImmunities: [],
				damageVulnerabilities: [],
			},
			savingThrows: {
				strength: save(0),
				dexterity: save(2),
				intelligence: save(0, -1),
				will: save(3),
			},
		},
	});
}

/** A Tiny owl with no armor: Walk 2, Fly 10, advantage on DEX saves, immune to poison. */
function owl(armor = 'none') {
	return standInOwl({
		size: 'tiny',
		token: { width: 0.5, height: 0.5, depth: 0.5 },
		system: {
			attributes: {
				armor,
				movement: { walk: 2, fly: 10, swim: 0, climb: 0, burrow: 0 },
				damageResistances: [],
				damageImmunities: ['poison'],
				damageVulnerabilities: ['cold'],
			},
			savingThrows: {
				strength: monsterSave(0),
				dexterity: monsterSave(0, 1),
				intelligence: monsterSave(1),
				will: monsterSave(0, -1),
			},
		},
	});
}

/** The armor type that damage, Defend and the sheets read for this actor now. */
const armorType = (actor: StandInCreature) =>
	actorArmorType({ system: actor.numbers() as never, effects: actor.effects });

const NEITHER = {
	armor: 'form',
	saves: 'form',
	speeds: 'form',
	size: 'form',
	defenses: 'form',
} as const;

const numbersOf = (system: Record<string, unknown>) => {
	const { attributes, savingThrows } = system as {
		attributes: Record<string, unknown>;
		savingThrows: Record<string, { mod: number; defaultRollMode: number }>;
	};
	return {
		armor: (attributes.armor as { value?: number }).value ?? attributes.armor,
		saves: Object.fromEntries(
			Object.entries(savingThrows).map(([key, { mod, defaultRollMode }]) => [
				key,
				[mod, defaultRollMode],
			]),
		),
		speeds: attributes.movement,
		size: attributes.sizeCategory,
		defenses: [
			attributes.damageResistances,
			attributes.damageImmunities,
			attributes.damageVulnerabilities,
		],
	};
};

describe('the numbers of a Form', () => {
	it('keeps every number except the size, as Look only does', async () => {
		const hero = tessa();
		const before = numbersOf(hero.numbers());

		await startActorTransformation(hero, { creature: owl() });

		expect(numbersOf(hero.numbers())).toEqual({ ...before, size: 'tiny' });
	});

	it("uses the creature's number when neither box is ticked", async () => {
		const hero = tessa();

		await startActorTransformation(hero, { creature: owl(), numbers: NEITHER });

		expect(numbersOf(hero.numbers())).toMatchObject({
			saves: {
				strength: [0, 0],
				dexterity: [0, 1],
				intelligence: [1, 0],
				will: [0, -1],
			},
			speeds: { walk: 2, fly: 10, swim: 0, climb: 0, burrow: 0 },
			size: 'tiny',
			defenses: [[], ['poison'], ['cold']],
		});
	});

	it('uses the higher number of each Speed, and of each save the better roll', async () => {
		const hero = tessa();

		await startActorTransformation(hero, {
			creature: owl(),
			numbers: { ...NEITHER, saves: 'higher', speeds: 'higher' },
		});

		expect(numbersOf(hero.numbers())).toMatchObject({
			saves: {
				strength: [0, 0],
				dexterity: [2, 1],
				intelligence: [1, 0],
				will: [3, 0],
			},
			speeds: { walk: 7, fly: 10 },
		});
	});

	it('keeps each number that is kept exactly as it was', async () => {
		const hero = tessa();
		const before = numbersOf(hero.numbers());

		await startActorTransformation(hero, {
			creature: owl('heavy'),
			numbers: { armor: 'keep', saves: 'keep', speeds: 'keep', size: 'keep', defenses: 'keep' },
		});

		expect(numbersOf(hero.numbers())).toEqual(before);
	});

	it('keeps the size of each token when the size is kept', async () => {
		const hero = tessa();
		const scene = standInScene();
		const token = scene.place(hero, { x: 300, y: 300 });

		await startActorTransformation(hero, {
			creature: owl(),
			numbers: { ...NEITHER, size: 'keep' },
		});

		expect(token._source).toMatchObject({ width: 1, height: 1, x: 300, y: 300 });
		expect(scene.writes).toEqual([]);
	});

	it('never changes the ability scores, skills or mana', async () => {
		const hero = tessa();
		const { abilities, resources } = hero.numbers();

		await startActorTransformation(hero, { creature: owl('heavy'), numbers: NEITHER });

		expect(hero.numbers()).toMatchObject({ abilities, resources });
	});

	it('gives every number back at the end', async () => {
		const hero = tessa();
		const before = hero.numbers();
		await startActorTransformation(hero, { creature: owl('medium'), numbers: NEITHER });

		await endActorTransformation(hero);

		expect(hero.numbers()).toEqual(before);
	});

	it('keeps a change that the actor got during the Form', async () => {
		const hero = tessa();
		await startActorTransformation(hero, { creature: owl(), numbers: NEITHER });
		const { attributes } = hero.source.system;

		(attributes.movement as { walk: number }).walk = 8;
		(attributes.damageResistances as string[]).push('cold');

		expect(numbersOf(hero.numbers())).toMatchObject({
			speeds: { walk: 2 },
			defenses: [[], ['poison'], ['cold']],
		});

		await endActorTransformation(hero);

		expect(numbersOf(hero.numbers())).toMatchObject({
			speeds: { walk: 8 },
			defenses: [['fire', 'cold'], [], []],
		});
	});

	it('keeps the numbers of a Form that was made before there were numbers', async () => {
		const hero = tessa();
		const before = hero.numbers();
		await hero.createEmbeddedDocuments('ActiveEffect', [
			{
				name: 'Owl form',
				system: {
					changes: [],
					form: { creature: { uuid: 'Actor.Owl', name: 'Owl' }, look: {}, tokenSize: {} },
				},
			},
		]);

		expect(hero.numbers()).toEqual(before);
	});
});

describe('the armor of a Form', () => {
	it('gives a hero the armor of a monster, and Defend then starts at 0 plus the bonuses that are on', async () => {
		const hero = tessa();

		await startActorTransformation(hero, { creature: owl('medium'), numbers: NEITHER });

		expect(armorType(hero)).toBe('medium');
		expect(numbersOf(hero.numbers()).armor).toBe(2);
	});

	it("keeps the hero's own armor when Armor is kept", async () => {
		const hero = tessa();

		await startActorTransformation(hero, {
			creature: owl('heavy'),
			numbers: { ...NEITHER, armor: 'keep' },
		});

		expect(armorType(hero)).toBe(null);
		expect(numbersOf(hero.numbers()).armor).toBe(5);
	});

	it('gives a monster the armor of the creature, or keeps its own', async () => {
		const ogre = standInCreature({
			name: 'Ogre',
			type: 'npc',
			system: { attributes: { armor: 'heavy' } },
		});
		const worg = standInCreature({
			name: 'Worg',
			type: 'npc',
			system: { attributes: { armor: 'heavy' } },
		});

		await startActorTransformation(ogre, { creature: owl('medium'), numbers: NEITHER });
		await startActorTransformation(worg, {
			creature: owl('medium'),
			numbers: { ...NEITHER, armor: 'keep' },
		});

		expect(armorType(ogre)).toBe('medium');
		expect(armorType(worg)).toBe('heavy');
	});
});

describe('a hero as the creature', () => {
	it('gives only its look, size and speeds', async () => {
		const ogre = standInCreature({
			name: 'Ogre',
			type: 'npc',
			system: {
				attributes: {
					armor: 'heavy',
					movement: { walk: 6, fly: 0, swim: 0, climb: 0, burrow: 0 },
					damageResistances: ['acid'],
					damageImmunities: [],
					damageVulnerabilities: [],
				},
				savingThrows: {
					strength: monsterSave(3),
					dexterity: monsterSave(0),
					intelligence: monsterSave(-1),
					will: monsterSave(1),
				},
			},
		});
		const before = numbersOf(ogre.numbers());

		await startActorTransformation(ogre, { creature: tessa(), numbers: NEITHER });

		expect(numbersOf(ogre.numbers())).toEqual({
			...before,
			speeds: { walk: 7, fly: 0, swim: 0, climb: 0, burrow: 0 },
		});
		expect(armorType(ogre)).toBe('heavy');
	});
});
