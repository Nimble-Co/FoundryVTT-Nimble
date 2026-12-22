import { hitDiceUpdate, spendHitDice } from '#utils/actor/temporaryHitDice.js';

interface HitDiceHealRequest {
	/** The dice spent, by die size. */
	spent: Readonly<Record<string, number>>;
	/** The rolls of the spent dice. */
	rolls: readonly Pick<Roll, 'total'>[];
	/** Off: the dice are spent and the HP does not change. */
	applyToHP: boolean;
}

interface HitDiceHeal {
	/** The sum of the rolls. A roll below 0 counts as 0. */
	rolled: number;
	/** The HP the hero got, after the max HP limit. */
	healed: number;
}

/**
 * The one heal of a Field Rest and of the sheet's Roll button: spend the dice (temporary
 * dice first), add the parts of the heal, then change the HP once.
 */
async function healWithHitDice(
	actor: NimbleCharacterInterface,
	{ spent, rolls, applyToHP }: HitDiceHealRequest,
): Promise<HitDiceHeal> {
	const spend: Record<string, number> = {};
	for (const [size, count] of Object.entries(spent)) {
		if (count < 1) continue;
		const stored = actor.system.attributes.hitDice[size] ?? {};
		Object.assign(spend, hitDiceUpdate(size, spendHitDice(stored, count)));
	}
	if (Object.keys(spend).length > 0) await actor.update(spend);

	const rolled = rolls.reduce((sum, roll) => sum + Math.max(roll.total ?? 0, 0), 0);
	if (!applyToHP || rolled < 1) return { rolled, healed: 0 };

	const { value, max } = actor.system.attributes.hp;
	await actor.applyHealing(rolled);
	return { rolled, healed: Math.max(Math.min(value + rolled, max) - value, 0) };
}

export type { HitDiceHeal, HitDiceHealRequest };
export { healWithHitDice };
