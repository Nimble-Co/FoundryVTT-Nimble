/** A Field Rest bonus rule on the hero, as the Field Rest window and the rest read it. */
interface FieldRestBonus {
	id: string;
	label: string;
	/** The name of the creature that gave it. */
	source: string | null;
	amount: number;
}

/** The hero's Field Rest bonuses that give 1 HP or more. */
function fieldRestBonusesOf(actor: { system: unknown }): FieldRestBonus[] {
	const listed = (actor.system as { attributes?: { fieldRestBonuses?: FieldRestBonus[] } })
		.attributes?.fieldRestBonuses;
	return (listed ?? []).filter((bonus) => bonus.amount > 0);
}

export type { FieldRestBonus };
export { fieldRestBonusesOf };
