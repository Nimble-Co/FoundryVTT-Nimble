import { hitDiceUpdate, spendHitDice } from '#utils/actor/temporaryHitDice.js';

/** HP that a rule adds once to the heal, such as Song of Rest. */
interface HitDiceHealBonus {
	label: string;
	/** The name of the creature that gave it. */
	source: string | null;
	amount: number;
}

interface HitDiceHealRequest {
	spent: Readonly<Record<string, number>>;
	rolls: readonly Pick<Roll, 'total'>[];
	/** Off: the dice are spent and the HP does not change. */
	applyToHP: boolean;
	/** Added once when 1 or more dice are spent. */
	bonuses?: readonly HitDiceHealBonus[];
}

interface HitDiceHeal {
	/** The sum of the rolls. A roll below 0 counts as 0. */
	rolled: number;
	/** The bonuses that were added: none when no die was spent or the HP does not change. */
	bonuses: HitDiceHealBonus[];
	/** The HP the hero got, after the max HP limit. */
	healed: number;
}

/**
 * Spends the dice (temporary dice first), then heals once with the sum of all the rolls and the
 * bonuses.
 */
async function healWithHitDice(
	actor: NimbleCharacterInterface,
	{ spent, rolls, applyToHP, bonuses = [] }: HitDiceHealRequest,
): Promise<HitDiceHeal> {
	const spend: Record<string, number> = {};
	for (const [size, count] of Object.entries(spent)) {
		if (count < 1) continue;
		const stored = actor.system.attributes.hitDice[size] ?? {};
		Object.assign(spend, hitDiceUpdate(size, spendHitDice(stored, count)));
	}
	const spentAny = Object.keys(spend).length > 0;
	if (spentAny) await actor.update(spend);

	const rolled = rolls.reduce((sum, roll) => sum + Math.max(roll.total ?? 0, 0), 0);
	const added = spentAny && applyToHP ? bonuses.filter((bonus) => bonus.amount > 0) : [];
	const total = added.reduce((sum, bonus) => sum + bonus.amount, rolled);
	if (!applyToHP || total < 1) return { rolled, bonuses: added, healed: 0 };

	const before = actor.system.attributes.hp.value;
	await actor.applyHealing(total);
	return {
		rolled,
		bonuses: added,
		healed: Math.max(actor.system.attributes.hp.value - before, 0),
	};
}

export type { HitDiceHeal, HitDiceHealBonus, HitDiceHealRequest };
export { healWithHitDice };
