import { describe, expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import {
	type StandInCreature,
	standInCreature,
	standInOwl,
} from '../../../../tests/fixtures/actorTransformation.js';
import { endActorTransformation, repairActorTransformation } from '../endActorTransformation.js';
import { startActorTransformation } from '../startActorTransformation.js';

interface Hp {
	value: number;
	max: number;
	temp: number;
}

/** A hero with 25 of 35 HP. */
function hero(hp: Partial<Hp> = {}) {
	return standInCreature({
		system: {
			attributes: { hp: { value: 25, max: 35, temp: 0, ...hp }, wounds: { value: 0, bonus: 0 } },
		},
	});
}

/** An owl with 8 HP. */
function owl() {
	return standInOwl({
		system: { attributes: { armor: 'none', hp: { value: 8, max: 8, temp: 0 } } },
	});
}

/** The HP that the sheet shows. */
const hpOf = (actor: ReturnType<typeof hero>) =>
	(actor.numbers() as { attributes: { hp: Hp } }).attributes.hp;

describe("the Form's HP", () => {
	it('keeps the HP of the actor, as Look only does', async () => {
		const tessa = hero();

		await startActorTransformation(tessa, { creature: owl() });

		expect(hpOf(tessa)).toEqual({ value: 25, max: 35, temp: 0 });
	});

	it("uses the creature's HP, and gives the actor its own HP back at the end", async () => {
		const tessa = hero();

		await startActorTransformation(tessa, { creature: owl(), numbers: { hp: 'form' } });

		expect(hpOf(tessa)).toEqual({ value: 8, max: 8, temp: 0 });

		await tessa.update({ 'system.attributes.hp.value': 3 });
		await endActorTransformation(tessa);

		expect(hpOf(tessa)).toEqual({ value: 25, max: 35, temp: 0 });
		expect(tessa.toObject().flags).toEqual({});
	});

	it('gives the HP back only once', async () => {
		const tessa = hero();
		await startActorTransformation(tessa, { creature: owl(), numbers: { hp: 'form' } });
		await endActorTransformation(tessa);

		await tessa.update({ 'system.attributes.hp.value': 20 });
		await repairActorTransformation(tessa);
		await endActorTransformation(tessa);

		expect(hpOf(tessa)).toEqual({ value: 20, max: 35, temp: 0 });
	});

	it('can use a custom maximum', async () => {
		const tessa = hero();

		await startActorTransformation(tessa, {
			creature: owl(),
			numbers: { hp: 'form' },
			hp: { max: 'custom', formula: '12' },
		});

		expect(hpOf(tessa)).toEqual({ value: 12, max: 12, temp: 0 });
	});
});

/** A hero with 2 Wounds, 3 temp HP, and Fury Dice that show 4 and 2. */
async function hurtBerserker() {
	const tessa = hero({ temp: 3 });
	await tessa.update({ 'system.attributes.wounds.value': 2 });
	await tessa.createEmbeddedDocuments('Item', [
		{ name: 'Fury', flags: { [SYSTEM_ID]: { dicePools: { fury: { faces: [4, 2] } } } } },
	]);
	return tessa;
}

/** What a hero has now: HP, temp HP, Wounds and Fury Dice. */
function valuesOf(actor: StandInCreature) {
	const { attributes } = actor.toObject().system as unknown as {
		attributes: { hp: Hp; wounds: { value: number } };
	};
	const fury = actor.items.find(({ name }) => name === 'Fury') as
		| { flags: { [SYSTEM_ID]: { dicePools: { fury: { faces: number[] } } } } }
		| undefined;
	return {
		hp: attributes.hp.value,
		temp: attributes.hp.temp,
		wounds: attributes.wounds.value,
		fury: fury?.flags[SYSTEM_ID].dicePools.fury.faces,
	};
}

/** In the Form: 5 damage on the HP, 1 more Wound, new temp HP, and one Fury Die spent. */
async function play(actor: StandInCreature) {
	const fury = actor.items.find(({ name }) => name === 'Fury')!;
	await actor.update({
		'system.attributes.hp.value': 20,
		'system.attributes.hp.temp': 6,
		'system.attributes.wounds.value': 3,
	});
	await actor.updateEmbeddedDocuments('Item', [
		{ _id: fury.id, [`flags.${SYSTEM_ID}.dicePools.fury.faces`]: [4] },
	] as never);
}

describe('the values at the end of a Form', () => {
	it('keep their current value by default', async () => {
		const tessa = await hurtBerserker();
		await startActorTransformation(tessa, { creature: owl() });

		await play(tessa);
		await endActorTransformation(tessa);

		expect(valuesOf(tessa)).toEqual({ hp: 20, temp: 6, wounds: 3, fury: [4] });
	});

	it('each go back to the value from the start', async () => {
		const tessa = await hurtBerserker();
		await startActorTransformation(tessa, {
			creature: owl(),
			keepAtEnd: { hp: false, tempHp: false, wounds: false, pools: false },
		});

		await play(tessa);
		await endActorTransformation(tessa);

		expect(valuesOf(tessa)).toEqual({ hp: 25, temp: 3, wounds: 2, fury: [4, 2] });
	});

	it("give back the actor's own HP when the Form had its own, and keep the rest", async () => {
		const tessa = await hurtBerserker();
		await startActorTransformation(tessa, { creature: owl(), numbers: { hp: 'form' } });

		await play(tessa);
		await endActorTransformation(tessa);

		expect(valuesOf(tessa)).toEqual({ hp: 25, temp: 6, wounds: 3, fury: [4] });
	});

	it('give back only the dice pools that were there at the start', async () => {
		const tessa = hero();
		await startActorTransformation(tessa, { creature: owl(), keepAtEnd: { pools: false } });
		await tessa.createEmbeddedDocuments('Item', [
			{ name: 'Fury', flags: { [SYSTEM_ID]: { dicePools: { fury: { faces: [3] } } } } },
		]);

		await endActorTransformation(tessa);

		expect(valuesOf(tessa).fury).toEqual([3]);
	});
});
