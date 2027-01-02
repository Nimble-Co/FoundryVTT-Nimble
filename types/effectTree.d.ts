import type { SpellSchoolFilter, SpellTierRange } from './cardEvent.d.ts';
import type { DamageNodeSource } from './damagePart.d.ts';
import type { HeldUsedUp } from './heldChange.d.ts';
import type { MomentRaise, RuleRaise } from './spellScaling.d.ts';
import type { Moment } from '#utils/lastsUntil/momentReached.js';
import type { ActorTransformCreatureRef } from '../src/models/activeEffect/nimbleEffectChoices.ts';

/** A Choose one option can spend a charge or a use from the cast it requires. */
export interface OptionPool {
	source: 'summon' | 'charge';
	identifier: string;
}

export type EffectNode = { usePool?: OptionPool } & (
	| ApplyEffectNode
	| DamageNode
	| DamageOutcomeNode
	| EndConditionsNode
	| HealingNode
	| MoveNode
	| PoolNode
	| SavingThrowNode
	| SummonCreatureNode
	| TextNode
	| UseItemNode
	| WoundNode
);

/** What a Use an Item step does not spend or check. */
export type UseItemFreeOf = 'action' | 'uses' | 'mana';

/** An item that a Use an Item step uses. The actor's own item with this identifier is used. */
export interface UseItemRef {
	identifier: string;
	name: string;
	img: string | null;
	uuid: string | null;
}

/**
 * Uses another item of the same actor: before the card, or from a button on the card. With more
 * than one item, the player chooses.
 */
export type UseItemNode = {
	id: string;
	type: 'useItem';
	items: UseItemRef[];
	when: 'beforeCard' | 'button';
	/** Text on the card. */
	text: string;
	freeOf: UseItemFreeOf[];
	/** The use gives no temp HP. */
	noTempHp: boolean;
	/** Leaves out the item that gave the actor's current Form. Steps from before it have none. */
	notCurrentForm?: boolean;
	/** A spell in `items` that the actor does not have is cast from a copy. */
	copyIfNotOwned?: boolean;
	/** In place of `items`: a spell the actor knows, in these tiers, that the player chooses. */
	spellTiers?: SpellTierRange | null;
	/** With `spellTiers`: only spells of these schools. */
	spellSchools?: SpellSchoolFilter;
	parentContext: string | null;
	parentNode: string | null;
};

/**
 * Brings a creature into play when the card's use resolves.
 *
 * The step names a Summon rule on the same item rather than restating it: that rule is where the
 * creature and its control, cost and ending already live, so an author writes them once.
 */
export type SummonCreatureNode = {
	id: string;
	type: 'summonCreature';
	/** The identifier of the Summon rule to use. Empty uses the item's only one. */
	summonIdentifier: string;
	/** How many creatures this use brings in. A formula against the user's roll data. */
	count: string;
	/** Text on the card's button. */
	text: string;
	parentContext: string | null;
	parentNode: string | null;
};

/** Ends the effects that give a negative condition, or a listed one, on the targets or the user. */
export type EndConditionsNode = {
	id: string;
	type: 'endConditions';
	recipient: 'self' | 'targets';
	/** negative: every negative condition. listed: only `conditions`. */
	which: 'negative' | 'listed';
	conditions: string[];
	parentContext: string | null;
	parentNode: string | null;
};

/** Gives Wounds to the card's targets or to the one who used the item. */
export type WoundNode = {
	id: string;
	type: 'wound';
	/** A whole number, 1 or more. */
	amount: number;
	/** A target larger than this size gets nothing (a rule's Largest size: Your size). */
	largestTargetSize?: string | null;
	recipient: 'self' | 'targets';
	parentContext: string | null;
	parentNode: string | null;
};

/**
 * A Movement Offer: a Free Move, Forced Movement or Teleport the card offers to
 * the recipient's owner as a guided drag. `distance` is a formula against the
 * source's roll data, with `@speed` as the recipient's walk speed.
 */
export type MoveNode = {
	id: string;
	type: 'move';
	kind: 'free' | 'forced' | 'teleport';
	/** `savers`: one move for each failed save of each creature, under On Failed Save. */
	recipient: 'self' | 'targets' | 'savers';
	distance: string;
	/** Per-size overrides of `distance`, keyed by the recipient's size category. */
	distanceBySize: Record<string, string>;
	ignoreDifficultTerrain: boolean;
	/** The text says "up to" the distance. Unset: only a move for free does. */
	upTo?: boolean;
	direction: 'any' | 'away' | 'toward';
	/** Who the direction is away from or toward. Unset: the actor of the card. */
	sourceName?: string;
	/** A teleport only to places the creature can see. Unset: anywhere in range. */
	sightOnly?: boolean;
	/** Words the card adds after the distance, for what the table checks. */
	cardText?: string;
	parentContext: string | null;
	parentNode: string | null;
};

export type PoolNode = {
	id: string;
	type: 'pool';
	poolType: 'dice' | 'charge';
	action: 'rollDie' | 'rollPool' | 'fillCount' | 'clear' | 'maximizeDie';
	poolIdentifier: string;
	value: number;
	predicate?: Record<string, unknown>;
	/**
	 * When true, the underlying roll helper does NOT post a separate chat
	 * card for the roll. Use when the feature's own activation card already
	 * displays the rolled faces (e.g. Rage's Fury Dice), to avoid a duplicate
	 * "<pool> 1dN -> N" message stacking on top of the feature card.
	 * Only meaningful for `rollDie` / `rollPool` actions.
	 */
	suppressChat?: boolean;
	parentContext: string | null;
	parentNode: string | null;
	result?: {
		applied: boolean;
		skipReason?:
			| 'predicate'
			| 'invalidAction'
			| 'unknownPool'
			| 'noActor'
			| 'poolEmpty'
			| 'allAtMax';
		poolLabel?: string;
		previousCount?: number;
		newCount?: number;
		rolledFaces?: number[];
		/** The dice pool's faces after the step. */
		faces?: number[];
	} | null;
};

export type ActionConsequence = {
	criticalHit?: EffectNode[];
	hit?: EffectNode[];
	failedSave?: EffectNode[];
	failedSaveBy?: Record<number, EffectNode[]>;
	miss?: EffectNode[];
	passedSave?: EffectNode[];
};

/**
 * Puts an effect on the card's targets or on the one who used the item. The
 * effect is a `transfer: false` Active Effect on the same item (`effectId`), or,
 * for a card a rule or an upcast makes, a condition with its Lasts Until.
 */
export type ApplyEffectNode = {
	id: string;
	type: 'applyEffect';
	effectId: string | null;
	/** The item that has the effect, when it is not the card's item (a node that a rule gives). */
	effectItemUuid?: string | null;
	/** A target larger than this size gets nothing (a rule's Largest size: Your size). */
	largestTargetSize?: string | null;
	condition?: string | null;
	lastsUntil?: Moment[];
	/**
	 * `savers`: each creature whose save from the card has the result of the step's branch.
	 * `heroes`: every hero a player owns, and the user; it applies on use, as `self` does.
	 */
	recipient: 'self' | 'targets' | 'savers' | 'heroes';
	/** A temp healing node of the same card: the effect gives that temp HP and takes back what is left. */
	tempHealingNodeId?: string | null;
	/** A move node of the same card: it makes no offer until the effect applies. */
	moveNodeId?: string | null;
	/** A self step that waits for its button and does not apply on use. Absent is false. */
	waitsForClick?: boolean;
	/** What the upcast adds to fields of the effect's rules. */
	ruleRaises?: RuleRaise[];
	/** What the upcast adds to the numbers of the effect's Lasts Until, by moment index. */
	momentRaises?: MomentRaise[];
	/** The creature that the user chose for a transformation effect, for every recipient. */
	formCreature?: ActorTransformCreatureRef | null;
	/** The uuids of the features that the user chose for a transformation effect. */
	formFeatures?: string[];
	parentContext: string | null;
	parentNode: string | null;
};

/** What a card shows of the effect: the item's effect, or the condition of a card a rule made. */
export interface ApplyEffectSource {
	name: string;
	/** The effect on its item, which its name opens. None for a condition. */
	uuid?: string | null;
	img: string;
	lastsUntil: readonly Moment[];
	/** The attack that uses up its Held Roll rule. */
	usedUp?: HeldUsedUp | null;
	escape: boolean;
}

export type EffectNodeDisposition = 'any' | 'friendly' | 'neutral' | 'hostile' | 'secret';

export type DamageNode = {
	id: string;
	type: 'damage';
	damageType: string;
	formula: string;
	canCrit?: boolean;
	canMiss?: boolean;
	/**
	 * When true the activation leaves this damage unrolled and the card shows a
	 * Roll Damage button instead. For damage that lands on a later trigger than
	 * the activation itself, where rolling up front would put a number on the
	 * card for something that has not happened yet.
	 */
	deferredRoll?: boolean;
	/** What a tick in the roll window multiplies the damage by. */
	damageMultiplier?: number;
	ignoreArmor?: boolean;
	/** How many steps lower the target's armor counts for this damage: Heavy to Medium to none. */
	lowerArmorSteps?: number;
	/** Flat damage that armor treats as a damage modifier, not as dice. */
	modifierOnly?: boolean;
	ignoreAllies?: boolean;
	targetDisposition?: EffectNodeDisposition;
	/** A bonus step that is the damage of another item of the attacker: that item's identifier. */
	fromItemIdentifier?: string | null;
	/** The feature that made this damage box. */
	source?: DamageNodeSource;
	/** Damage for all the dice of the first damage roll: with the dice divided, each target takes its part. */
	dividesWithDice?: boolean;
	/** The token that alone takes this damage, when the dice of the attack are divided. */
	forTarget?: string;
	/** Dice of the attack roll that another target takes: a crit of the attack is a crit of them. */
	sharesAttackRoll?: boolean;
	on?: ActionConsequence;
	parentContext: string | null;
	parentNode: string | null;
	roll?: Record<string, any>;
	rollMode?: number;
};

export type DamageOutcomeNode = {
	id: string;
	type: 'damageOutcome';
	damageMultiplier?: number;
	damageType?: string;
	targetDisposition?: EffectNodeDisposition;
	ignoreArmor?: boolean;
	/** How many steps lower the target's armor counts for this damage: Heavy to Medium to none. */
	lowerArmorSteps?: number;
	/** Flat damage that armor treats as a damage modifier, not as dice. */
	modifierOnly?: boolean;
	ignoreAllies?: boolean;
	/** The token that alone takes this damage, from the damage it is the outcome of. */
	forTarget?: string;
	/** From the damage it is the outcome of: dice of the attack roll that another target takes. */
	sharesAttackRoll?: boolean;
	outcome: 'fullDamage' | 'halfDamage';
	/** Who takes the damage: unset is the targets; `self` is the creature that uses this, with a button. */
	recipient?: 'self';
	roll?: Record<string, any>;
	/** The feature that made the damage box, from its damage step. */
	source?: DamageNodeSource;
	parentContext: string;
	parentNode: string;
};

export type HealingNode = {
	id: string;
	type: 'healing';
	/** `setHp`: the user's HP becomes the value, not above max HP. It goes to the user. */
	healingType: 'healing' | 'tempHealing' | 'setHp';
	formula: string;
	/** `self` goes to the one who used the item, with no target. Absent goes to the card's targets. */
	recipient?: 'self';
	/** Healing for the user that waits for its button. Absent is false. */
	waitsForClick?: boolean;
	targetDisposition?: EffectNodeDisposition;
	parentContext: string | null;
	parentNode: string | null;
	roll?: Record<string, any>;
};

export type SavingThrowNode = {
	id: string;
	type: 'savingThrow';
	/** A number or a formula. Empty: see `resolveSaveNodeDC`. */
	saveDC?: number | string;
	/** @deprecated Use savingThrowType instead */
	saveType?: 'strength' | 'dexterity' | 'intelligence' | 'will';
	savingThrowType: 'strength' | 'dexterity' | 'intelligence' | 'will';
	sharedRolls?: DamageNode[];
	on?: ActionConsequence;
	/** Added to the saver's own roll mode: 1 advantage, -1 disadvantage. Unset: 0. */
	rollMode?: number;
	/** Each creature saves again after each failed save, until it succeeds or the run stops. */
	repeat?: boolean;
	/** The text of the button that stops the repeats. */
	stopText?: string;
	parentContext: string | null;
	parentNode: string | null;
	roll?: Record<string, unknown>;
};

export type TextNode = {
	id: string;
	type: 'note';
	noteType: 'flavor' | 'general' | 'reminder' | 'warning';
	text: string;
	parentContext: string | null;
	parentNode: string | null;
};
