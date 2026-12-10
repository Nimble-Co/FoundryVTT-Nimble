import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DamageRoll } from '../DamageRoll.js';
import { PrimaryDie } from '../terms/PrimaryDie.js';

const BaseRoll = Object.getPrototypeOf(DamageRoll.prototype);
let originalEvaluate: PropertyDescriptor | undefined;

beforeEach(() => {
	originalEvaluate = Object.getOwnPropertyDescriptor(BaseRoll, '_evaluate');
	Object.defineProperty(BaseRoll, '_evaluate', {
		value: async function () {
			return this;
		},
		configurable: true,
		writable: true,
	});
});

afterEach(() => {
	if (originalEvaluate) Object.defineProperty(BaseRoll, '_evaluate', originalEvaluate);
	else delete BaseRoll._evaluate;
});

function minionRoll(formula: string, options: Partial<DamageRoll.Options> = {}) {
	return new DamageRoll(
		formula,
		{},
		{
			canCrit: false,
			canMiss: true,
			rollMode: 0,
			primaryDieValue: 0,
			primaryDieModifier: 0,
			minionPool: true,
			...options,
		},
	);
}

function poolDice(roll: DamageRoll) {
	return roll.terms.filter((t): t is PrimaryDie => t instanceof PrimaryDie);
}

/** Puts the kept faces on each pool die, after any Primary Die change. */
async function rollFaces(roll: DamageRoll, faces: number[]) {
	poolDice(roll).forEach((die, index) => {
		die.results = [{ result: faces[index], active: true }];
		(die as unknown as { _evaluated: boolean })._evaluated = true;
	});
	await (roll as unknown as { _evaluate(): Promise<unknown> })._evaluate();
	return roll;
}

describe('minion pool', () => {
	it('makes each die of the pool a Primary Die with the Primary Die change', () => {
		const roll = minionRoll('4d6', { primaryDieModifier: -1 });

		expect(poolDice(roll)).toHaveLength(4);
		expect(poolDice(roll).map((die) => die.options.faceBonus)).toEqual([-1, -1, -1, -1]);
		expect(roll.primaryDie).toBe(poolDice(roll)[0]);
	});

	it('splits the dice added to the roll, as Add to roll gives 1d6+3d6', async () => {
		const roll = minionRoll('1d6+3d6', { primaryDieModifier: -1 });

		expect(poolDice(roll).map((die) => die.options.faceBonus)).toEqual([-1, -1, -1, -1]);
		await rollFaces(roll, [1, 4, 4, 4]);
		expect(roll.isMiss).toBe(false);
		expect(roll.total).toBe(12);
	});

	it('leaves a number and a die that is taken away out of the pool', () => {
		const roll = minionRoll('2d6+1-1d4');

		expect(poolDice(roll)).toHaveLength(2);
	});

	it('drops a die that misses and hits with the rest', async () => {
		const roll = await rollFaces(minionRoll('4d6'), [1, 4, 4, 4]);

		expect(roll.isMiss).toBe(false);
		expect(roll.total).toBe(12);
	});

	it('drops a missed die that is not the first one', async () => {
		const roll = await rollFaces(minionRoll('4d6'), [5, 5, 5, 1]);

		expect(roll.isMiss).toBe(false);
		expect(roll.total).toBe(15);
	});

	it('misses when every die misses', async () => {
		const roll = await rollFaces(minionRoll('3d6'), [1, 1, 1]);

		expect(roll.isMiss).toBe(true);
		expect(roll.total).toBe(0);
	});

	it('cannot crit on a die at its max', async () => {
		const roll = await rollFaces(minionRoll('2d6'), [6, 6]);

		expect(roll.isCritical).toBe(false);
		expect(roll.total).toBe(12);
	});

	it('rolls one more die for the pool with advantage and removes the lowest', async () => {
		const roll = minionRoll('2d6', { rollMode: 1 });

		expect(poolDice(roll).map((die) => [die.number, die.modifiers])).toEqual([
			[1, []],
			[1, []],
			[1, []],
		]);
		await rollFaces(roll, [3, 5, 2]);
		expect(roll.isMiss).toBe(false);
		expect(roll.total).toBe(8);
	});

	it('removes the highest die with disadvantage', async () => {
		const roll = await rollFaces(minionRoll('2d6', { rollMode: -1 }), [3, 5, 2]);

		expect(roll.total).toBe(5);
	});

	it('removes the leftmost die on a tie', async () => {
		const roll = await rollFaces(minionRoll('2d6', { rollMode: 1 }), [2, 2, 5]);

		expect(poolDice(roll).map((die) => die.results[0].active)).toEqual([false, true, true]);
		expect(roll.total).toBe(7);
	});

	it('removes a die with advantage before a die misses', async () => {
		const roll = await rollFaces(minionRoll('2d6', { rollMode: 1 }), [1, 1, 4]);

		expect(roll.isMiss).toBe(false);
		expect(roll.total).toBe(4);
	});

	it('sets a set Primary Die value on the first die only', () => {
		const roll = minionRoll('3d6', { primaryDieValue: 4 });

		expect(poolDice(roll).map((die) => die.results.length)).toEqual([1, 0, 0]);
	});

	it('keeps the advantage of a single die on its own Primary Die', () => {
		const roll = minionRoll('1d6', { rollMode: 1 });

		expect(poolDice(roll).map((die) => [die.number, die.modifiers])).toEqual([[2, ['khn']]]);
	});

	it('keeps one Primary Die for a pool with no minionPool', () => {
		const roll = minionRoll('4d6', { minionPool: false });

		expect(poolDice(roll)).toHaveLength(1);
	});

	it('keeps one Primary Die for a single die', () => {
		const roll = minionRoll('1d6');

		expect(poolDice(roll)).toHaveLength(1);
	});
});
