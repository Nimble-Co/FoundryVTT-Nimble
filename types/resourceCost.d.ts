import type { OverdraftConsequence } from './spellCost.d.ts';

/** A cost of one amount. Mana, temp HP: spent. HP, Wounds: sacrificed. */
export type AmountCostKind = 'mana' | 'hp' | 'tempHp' | 'wounds';

/** What a cost takes from the creature. Hit Dice are spent, one count for each die size. */
export type ResourceCostKind = AmountCostKind | 'hitDice';

/** A count for each Hit Die size, keyed by the size, such as `{ 8: 2, 6: 1 }`. */
export type HitDiceCounts = Record<string, number>;

/** A number, a formula such as `@abilities.will.mod`, or a roll such as `1d4`. */
export type ResourceCostAmount = number | string;

/**
 * A fixed cost takes its amount; a variable one lets the player choose between min and max,
 * which are formulas.
 */
export type ResourceCostSpend = { mode: 'fixed' } | { mode: 'variable'; min: string; max: string };

/** What a use that needs more than the creature has does. */
export type UsingBeyondWhatYouHave = 'notAllowed' | 'allowed' | Exclude<OverdraftConsequence, ''>;

/** One cost in one resource, as the cost ledger checks and spends it. */
export interface ResourceCost {
	kind: ResourceCostKind;
	amount: ResourceCostAmount;
	spend: ResourceCostSpend;
	beyond: UsingBeyondWhatYouHave;
	/** The name of what the cost is for, for notices and the card. */
	source?: string;
	/** The rule the cost comes from, which keys the amount the player chose. */
	id?: string;
	/** The roll a rolled amount came from, once it is rolled. */
	roll?: string;
	/** Hit Dice: the count of each size the use spends. `amount` is their sum. */
	dice?: HitDiceCounts;
	/** Hit Dice: the Field Rest maximize rules (Odd Constitution) apply to the roll. */
	fieldRestMaximize?: boolean;
	/** Hit Dice: the sum the spent dice rolled. */
	rolled?: number;
}

/** Asks the player to confirm costs that need more than the creature has. True to go on. */
export type ConfirmBeyond = (costs: ResourceCost[]) => Promise<boolean>;

/**
 * What one use spent or sacrificed of each kind, as the item's formulas read it in `@cost`.
 * `hitDiceRoll` is the sum the spent Hit Dice rolled; before the roll, the window reads the dice.
 */
export type ResourceCostRollData = Record<ResourceCostKind, number> & {
	hitDiceRoll: number | string;
};

/** One cost of a use, as its chat card keeps it. */
export interface CardResourceCost {
	kind: ResourceCostKind;
	amount: number;
	/** The name of what the cost is for. */
	source: string;
	/** The roll of a rolled amount, such as `1d4`. */
	roll?: string;
	/** Hit Dice: the sum the spent dice rolled. */
	rolled?: number;
}
