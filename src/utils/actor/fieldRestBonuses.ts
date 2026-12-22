import type { HitDiceHealBonus } from '#utils/actor/healWithHitDice.js';

/** A Field Rest bonus rule on the hero, as the Field Rest window and the rest read it. */
interface FieldRestBonus extends HitDiceHealBonus {
	/** The rule on the document that holds it. */
	id: string;
}

/** The hero's Field Rest bonuses. The rule lists only 1 HP or more. */
function fieldRestBonusesOf(actor: { system: unknown }): FieldRestBonus[] {
	const listed = (actor.system as { attributes?: { fieldRestBonuses?: FieldRestBonus[] } })
		.attributes?.fieldRestBonuses;
	return listed ?? [];
}

export type { FieldRestBonus };
export { fieldRestBonusesOf };
