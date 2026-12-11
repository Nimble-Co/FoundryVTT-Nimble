/** The Temporary Hit Dice on an Initiative card. */
export interface CardInitiativeHitDice {
	feature: string;
	dieSize: number;
	/** The starting actions on the card: the number of dice it gives. */
	count: number;
	/** The hero has the dice. False until the card button, with Feature Effects off. */
	given: boolean;
	combatId: string;
}
