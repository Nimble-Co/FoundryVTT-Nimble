import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { primaryDiceToPick, rerollableFor } from '#utils/reroll/rerollDieChoice.js';
import { DamageRoll } from '../DamageRoll.js';
import { changeOneDie, pickableDice, rerollOneDie } from '../oneDieReroll.js';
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

/** A pool rolled with `rolled` on its dice; each kept face holds the Primary Die change. */
async function rolledPool(formula: string, rolled: number[], options: Partial<DamageRoll.Options>) {
	const roll = minionRoll(formula, options);
	const add = Number(options.primaryDieModifier) || 0;
	poolDice(roll).forEach((die, index) => {
		die.results = [{ result: Math.max(1, Math.min(6, rolled[index] + add)), active: true }];
		if (add) die.options.rolledFace = rolled[index];
		(die as unknown as { _evaluated: boolean })._evaluated = true;
	});
	await (roll as unknown as { _evaluate(): Promise<unknown> })._evaluate();
	Object.assign(roll, { _evaluateASTSync: () => 0 });
	vi.spyOn(foundry.dice.Roll, 'fromData').mockImplementation(((data: { class?: string }) =>
		data.class === 'Roll' ? data : roll) as never);
	return roll;
}

const draws = (...values: number[]) => {
	const queue = [...values];
	return async () => queue.shift() ?? 1;
};

describe('a reroll on a minion pool', () => {
	const ANTICIPATE = { primaryDieModifier: -1 };

	beforeEach(() => {
		(CONFIG.Dice as unknown as { parser: unknown }).parser = { toAST: () => null };
	});

	afterEach(() => {
		vi.restoreAllMocks();
		delete (CONFIG.Dice as unknown as { parser?: unknown }).parser;
	});

	it('lists each die as a Primary Die with its change, a missed die too, not a removed one', async () => {
		const roll = await rolledPool('2d6', [2, 2, 5], { ...ANTICIPATE, rollMode: 1 });

		expect(pickableDice(roll)).toEqual([
			{ term: 2, result: 0, faces: 6, value: 1, role: 'primary', bonus: -1 },
			{ term: 4, result: 0, faces: 6, value: 4, role: 'primary', bonus: -1 },
		]);
	});

	it('gives a missed die its change on the new face, so it counts again', async () => {
		const roll = await rolledPool('3d6', [2, 5, 5], ANTICIPATE);
		expect(roll.total).toBe(8);

		await rerollOneDie(roll, { term: 0, result: 0 }, { draw: draws(6) });

		expect(poolDice(roll)[0].results[0]).toMatchObject({ result: 5, active: true });
		expect(poolDice(roll)[0].options.rolledFace).toBe(6);
		expect(roll.isMiss).toBe(false);
		expect(roll.total).toBe(13);
	});

	it('misses when a reroll makes the last die that hit miss', async () => {
		const roll = await rolledPool('2d6', [2, 5], ANTICIPATE);
		expect(roll.isMiss).toBe(false);

		await rerollOneDie(roll, { term: 2, result: 0 }, { draw: draws(2) });

		expect(roll.isMiss).toBe(true);
		expect(roll.total).toBe(0);
	});

	it('changes a missed die to a set face', async () => {
		const roll = await rolledPool('2d6', [2, 5], ANTICIPATE);

		await changeOneDie(roll, { term: 0, result: 0 }, { mode: 'set', value: 4 });

		expect(poolDice(roll)[0].results[0]).toMatchObject({ result: 4, active: true });
		expect(roll.total).toBe(8);
	});

	it('has the player pick which Primary Die a Primary Die reroll uses', async () => {
		const roll = await rolledPool('2d6', [2, 5], ANTICIPATE);
		const found = { current: () => roll } as never;

		expect(primaryDiceToPick(found)).toHaveLength(2);
		expect(rerollableFor(found, 'primaryDie')).toBeNull();
		expect(rerollableFor(found, 'primaryDie', { term: 0, result: 0 })).not.toBeNull();
	});
});
