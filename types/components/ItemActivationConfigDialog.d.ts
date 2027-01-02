import type { EffectNode } from '#types/effectTree.js';
import type { ResourceCost } from '#types/resourceCost.d.ts';
import type { UseOptionGroup } from '#types/useOption.d.ts';
import type { ConditionRollMode } from '#types/conditionRollMode.d.ts';
import type {
	ActorTransformCreatureAnswers,
	ActorTransformFeatureAnswers,
	ActorTransformQuestion,
} from '#types/actorTransformation.d.ts';
import type { DiceDivision } from '../../src/managers/itemActivation/diceDivision.js';
import type { DiceShare } from '../../src/utils/damage/evenDiceShares.js';
export type { AttackDelivery } from '#utils/damage/attackDelivery.js';

export interface SpendablePool {
	id: string;
	identifier: string;
	label: string;
	dieSize: string;
	faces: number[];
	consumption: 'manual' | 'autoBonus';
	bonusOnAttackDelivery: 'melee' | 'ranged' | 'any' | null;
}

export interface SpendableChargePool {
	id: string;
	identifier: string;
	label: string;
	dieSize: string;
	current: number;
	max: number;
}

/** A charge pool the activated item spends a player-chosen amount from. */
export interface VariableChargeSpend {
	poolId: string;
	label: string;
	/** Smallest legal spend. */
	minimum: number;
	/** Largest legal spend, already clamped to the pool's current charges. */
	limit: number;
}

export interface AutoBonusSummary {
	id: string;
	label: string;
	faces: number[];
	total: number;
}

export interface PoolBonusEntry {
	face: number;
	label: string;
}

export interface ChargeBonusFragment {
	formula: string;
	display: string;
	label: string;
}

export interface ConsumedPoolDie {
	poolId: string;
	faceIndex: number;
}

export interface ConsumedChargePool {
	poolId: string;
	count: number;
}

/** One of the root effects of a use that does one thing or the other, as the window offers it. */
export type EffectChoice = import('#utils/activation/effectChoices.js').EffectChoice;

export interface ItemActivationConfigDialogSubmitData {
	rollMode: number;
	rollFormula: string;
	situationalModifiers: string;
	primaryDieValue: number | null | undefined;
	primaryDieModifier: number | null | undefined;
	rollHidden: boolean;
	consumedPoolDice: ConsumedPoolDie[];
	consumedChargePools: ConsumedChargePool[];
	/**
	 * Charges spent by variable consumers, which effect formulas read as `@spent`.
	 * Kept apart from `consumedChargePools` because the two are bounded
	 * differently: a variable spend is the amount the activation resolves
	 * against, a rollable charge spend is a rider on it.
	 *
	 * Optional: the upcast dialog submits the same shape without it.
	 */
	consumedVariableCharges?: ConsumedChargePool[];
	/** The amounts chosen for the item's variable Spend or Sacrifice costs, keyed by rule id. */
	resourceAmounts?: Record<string, number>;
	/** The condition ticks that were on, apart from `rollMode`. */
	conditionRollModes?: ConditionRollMode[];
	/** With Feature Effects off, the keys of the Held Changes the player ticked. */
	heldChosen?: string[];
	/** How the player divided the dice of the attack among its targets. */
	diceShares?: DiceShare[];
	/** The creature that the player picked for each transformation effect, by node id. */
	formCreatures?: ActorTransformCreatureAnswers;
	/** The features that the player chose for each transformation effect, by node id. */
	formFeatures?: ActorTransformFeatureAnswers;
	/** The id of the root effect the player picked, for a use that does one thing or the other. */
	effectChoice?: string;
}

export interface ItemActivationConfigDialogInstance {
	submitActivation: (results: ItemActivationConfigDialogSubmitData) => void;
}

export interface ItemActivationConfigDialogProps {
	actor: Actor;
	dialog: ItemActivationConfigDialogInstance;
	item: Item;
	rollMode?: number;
	/** which attack of the turn this is, when the roll starts with Rushed Attack disadvantage */
	rushedAttack?: number;
	/** the actions that this use spends */
	spendsActions?: number;
	/** What makes this attack free, said in the window. */
	attackNote?: string;
	/** The cast ignores disadvantage by itself, so it spends no Held Change that does. */
	ignoreDisadvantage?: boolean;
	/** What this use spends or sacrifices through Spend or Sacrifice rules. */
	resourceCosts?: ResourceCost[];
	/** The Spell or Attack Options the attacker can turn on for this weapon. */
	useOptionGroups?: UseOptionGroup[];
	/** The identifier of the feature the attack is made through. */
	attackOrigin?: string;
	/** The extra targets share one attack, so the first target decides. */
	sharesOneAttack?: boolean;
	/** The dice of the attack the player divides among its targets. */
	diceDivision?: DiceDivision;
	/** The creature choices of the transformation effects of the use. */
	actorTransformQuestions?: ActorTransformQuestion[];
	/** A rule makes the use free of its use limits, so it spends no charge. */
	freeOfUses?: boolean;
	confirmedShortfalls?: readonly import('#utils/chargePool/types.js').ChargeShortfall[];
	/** A cast can change the attack dice before the window opens. */
	preparedEffects?: EffectNode[];
	/** The root effects of a use that does one thing or the other, for the player to pick from. */
	effectChoices?: EffectChoice[];
	/** A line at the top that says why the window opened, such as a drop to 0 HP. */
	lead?: string;
	/** The Font Awesome classes of an icon before the lead line. */
	leadIcon?: string;
	/** A line under the fields, such as what a use does. */
	note?: string;
	/** The roll button names the Hit Dice the use spends ("Spend 2 Hit Dice"). */
	namesSpend?: boolean;
	/** The words on Cancel, when the close is a choice. */
	cancelLabel?: string;
}
