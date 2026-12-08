import type { ActorTransformHpChoices } from '../../models/activeEffect/nimbleEffectChoices.js';

export interface RollDataHolder {
	getRollData(): object;
}

/** A number, or a formula with no dice, from the actor's roll data. Null when it gives no number. */
function customMaxHp(actor: RollDataHolder, formula: string): number | null {
	if (!formula.trim()) return null;
	try {
		const roll = new Roll(formula, actor.getRollData() as never);
		if (roll.isDeterministic === false) return null;
		const total = Number(roll.evaluateSync().total);
		return Number.isFinite(total) ? Math.floor(total) : null;
	} catch {
		return null;
	}
}

/** The maximum HP of a Form: the creature's, or a custom one. Null when it is not 1 or more. */
export function actorTransformMaxHp(
	actor: RollDataHolder,
	creatureHp: number | null,
	{ max, formula }: Pick<ActorTransformHpChoices, 'max' | 'formula'>,
): number | null {
	const value = max === 'custom' ? customMaxHp(actor, formula) : creatureHp;
	return value !== null && value >= 1 ? value : null;
}
