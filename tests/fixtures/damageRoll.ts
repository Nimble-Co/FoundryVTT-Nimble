import { DamageRoll } from '../../src/dice/DamageRoll.js';

/** A damage roll that can crit and miss, with no roll mode and no Primary Die value. */
export function damageRoll(formula: string, options: Partial<DamageRoll.Options> = {}): DamageRoll {
	return new DamageRoll(formula, {}, {
		canCrit: true,
		canMiss: true,
		rollMode: 0,
		primaryDieValue: 0,
		primaryDieModifier: 0,
		...options,
	} as DamageRoll.Options);
}

/**
 * Runs `roll._evaluate(evaluation)` with the `_evaluate` of the class DamageRoll extends swapped
 * for `baseEvaluate`, so only the DamageRoll part runs. The base method is put back after.
 */
export async function evaluateOverBase(
	roll: DamageRoll,
	baseEvaluate: (this: DamageRoll, evaluation: { maximize?: boolean }) => unknown = function (
		this: DamageRoll,
	) {
		return this;
	},
	evaluation?: object,
): Promise<void> {
	const base = Object.getPrototypeOf(DamageRoll.prototype);
	const own = Object.getOwnPropertyDescriptor(base, '_evaluate');
	Object.defineProperty(base, '_evaluate', {
		value: async function (this: DamageRoll, options: { maximize?: boolean }) {
			return baseEvaluate.call(this, options);
		},
		configurable: true,
		writable: true,
	});
	try {
		await (roll as unknown as { _evaluate(options?: object): Promise<void> })._evaluate(evaluation);
	} finally {
		if (own) Object.defineProperty(base, '_evaluate', own);
		else delete base._evaluate;
	}
}
