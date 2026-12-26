import { hitDiceUpdate, spendHitDice } from '#utils/actor/temporaryHitDice.js';

interface HitDiceHealRequest {
	spent: Readonly<Record<string, number>>;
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

/** Spends the dice (temporary dice first), then heals once with the sum of all the rolls. */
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

	const before = actor.system.attributes.hp.value;
	await actor.applyHealing(rolled);
	return { rolled, healed: Math.max(actor.system.attributes.hp.value - before, 0) };
}

export type { HitDiceHeal, HitDiceHealRequest };
export { healWithHitDice };
