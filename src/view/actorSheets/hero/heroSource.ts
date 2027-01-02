import type { AbilityKeyType } from '#types/abilityKey.js';
import type { SaveKeyType } from '#types/saveKey.js';
import type { SkillKeyType } from '#types/skillKey.js';
import type { CompanionLike } from '#utils/companions/companionLike.js';
import type { NearbyOffer } from '#utils/companions/nearbyOffers.js';
import type { CannotUseEntry } from '#utils/heroicActions/cannotUse.js';
import type { HeroicReactionKey } from '#utils/incomingReactions/heroicActions.js';
import type { ActiveSummonLike } from '#utils/summons/activeSummonLike.js';
import type { SummonNeed } from '#utils/summons/summonNeeds.js';
import type { SummonDefinition } from '#utils/summons/summonRules.js';
import type { MonsterArmorType } from '../../../models/activeEffect/nimbleEffectChoices.js';
import type { ActorTransformLike } from '../shared/actorTransformView.ts';
import type { PoolRecovery } from '../shared/poolRecovery.ts';
import type { PortraitFlags } from '../shared/portrait.ts';
import type {
	ChargePoolLike,
	ConditionLike,
	DicePoolLike,
	EffectLike,
	Format,
	ItemLike,
	Localize,
} from '../shared/sheetSource.ts';

export interface RolledValue {
	mod: number;
	/** stacked advantage (positive) or disadvantage (negative) from rules */
	defaultRollMode: number;
}

export interface HeroActorLike {
	minionCommands?: import('./minionCommands.ts').MinionCommand[];
	id: string;
	name: string;
	/** the stored name: the one that you edit */
	ownName: string;
	img: string;
	/** null in the normal form */
	form: ActorTransformLike | null;
	system: {
		abilities: Record<AbilityKeyType, RolledValue>;
		savingThrows: Partial<Record<SaveKeyType, RolledValue>>;
		skills: Record<SkillKeyType, RolledValue>;
		attributes: {
			hp: { value: number; max: number; temp: number };
			wounds: { value: number; max: number; bonus: number };
			/** `type` is the monster armor that a Form gives the hero, or null for the hero's own. */
			armor: { value: number; type: MonsterArmorType | null };
			initiative: RolledValue & { bonuses: string };
			movement: Record<string, number>;
			sizeCategory: string;
			hitDice: Record<string, { current: number; temporary?: number; bonus?: number }>;
			bonusHitDice: { size: number; value: number }[];
			hitDiceSizeBonus: number;
			damageResistances: string[];
			damageImmunities: string[];
			damageVulnerabilities: string[];
		};
		proficiencies: { languages: string[]; armor: string[]; weapons: string[] };
		resources: {
			mana: { current: number; max: number; baseMax: number };
			/** null: the tier comes from the spells that the hero has */
			highestUnlockedSpellTier: number | null;
			inspiration: boolean;
		};
		levelUpHistory: unknown[];
		conditionImmunities: string[];
		cannotUse?: CannotUseEntry[];
		currency: Record<string, number>;
		inventory: {
			totalSlots: number;
			usedSlots: number;
			bonusSlots: number;
			/** by container id, in the units of its capacity */
			containerCapacityUsage: Record<string, number>;
		};
		details: { age: string; height: string; weight: string; gender: string; notes: string };
		/** what this hero's features can summon, published by their Summon rules */
		summons?: SummonDefinition[];
		/** the items that only work while a Summon rule of theirs has a creature in play */
		summonNeeds?: SummonNeed[];
	};
	/** the companion actors this hero has linked, resolved from the uuids on its flag */
	companions: CompanionLike[];
	/** the casts this hero has in play, one entry per cast */
	activeSummons: ActiveSummonLike[];
	/** what creatures standing near this one are offering it right now */
	nearbyOffers: NearbyOffer[];
	flags: PortraitFlags & {
		summonImages?: unknown;
		showPassiveSkillScores?: boolean;
		/** the groups of the Spells tab; none = by tier */
		spellsBy?: SpellsBy;
		/** absent = on */
		trackInventorySlots?: boolean;
		/** absent = on */
		includeCurrencyBulk?: boolean;
		/** absent = on */
		automaticallyExecuteAvailableMacros?: boolean;
	};
	items: ItemLike[];
	effects: EffectLike[];
}

export interface HeroCombatState {
	initiativeRolled: boolean;
	/** a roll is on its way: the button waits */
	initiativePending: boolean;
	isTurn: boolean;
	actions: {
		current: number;
		/** the actions of a turn, with the extra actions */
		effectiveMax: number;
		/** the next turn starts with this many more (or fewer) actions */
		pendingDelta: number;
		/** an extra action stays inside the limit of a turn */
		mayAdd: boolean;
	};
	/** the heroic reactions that the hero used this round */
	reactionsSpent: HeroicReactionKey[];
}

/** How the Spells tab groups the spells. */
export type SpellsBy = 'tier' | 'school';

/** A charge pool that an item has or spends from (`getPoolsForItem`, hidden pools left out). */
export interface ItemPoolLike {
	id: string;
	label: string;
	current: number;
	max: number;
	/** the book gives no cap: show the count alone */
	hideMax?: boolean;
	/** Fixed charges drawn from a shared resource, separate from the item’s own uses. */
	sharedCost?: number;
	/** the charges that one use of the item spends */
	need: number;
	per: PoolRecovery | null;
}

/** Why the charge gate (`validateItemChargeConsumption`) stops a use. */
export interface ChargeGateLike {
	shortfalls?: readonly import('#utils/chargePool/types.js').ChargeShortfall[];
	code:
		| 'poolMissing'
		| 'insufficientCharges'
		| 'conflictingConsumers'
		| 'unofferableSpend'
		| 'usedThisTurn';
	poolLabel: string;
	poolMax: number;
	canRepeatSummon?: boolean;
	per: PoolRecovery | null;
}

/** A `diceConsumer` rule in manual mode: you pick dice from its pool to spend. */
export interface DiceConsumerLike {
	ruleId: string;
	poolId: string;
	/** the rule label, or the item name */
	label: string;
	/** the most dice that one spend takes; null for no limit */
	cap: number | null;
	/** the outcome raises a die to its top face, so a die already at the top cannot be picked */
	maximize: boolean;
}

/** What the system works out for one item, beyond its own fields. */
export interface HeroItemState {
	/** actions that one use spends, with the action cost rules; 0 for no action cost */
	actionCost: number;
	pools: ItemPoolLike[];
	/** null: the gate lets the use go, or resource spending is off */
	gate: ChargeGateLike | null;
	/** the hero has an enabled effect that a use of this item gave */
	active: boolean;
	diceConsumers: DiceConsumerLike[];
}

export interface HeroSheetContext {
	localize: Localize;
	format: Format;
	/** null: the actor has no combatant in the combat of this scene */
	combat: HeroCombatState | null;
	/** mana comes only when you roll Initiative */
	manaFromInitiative: boolean;
	/** the levels with a choice that the hero did not make */
	missingLevelSelections: number[];
	/** key to name, as Foundry shows it (world renames included) */
	labels: {
		conditions: Record<string, string>;
		damageTypes: Record<string, string>;
		languages: Record<string, string>;
		armorTypes: Record<string, string>;
		spellSchools: Record<string, string>;
		/** the headings of the selection groups of a class; a group with no entry gets its key in Title Case */
		featureGroups: Record<string, string>;
	};
	/** every condition of the system, A to Z, with the ones on the hero marked */
	conditions: ConditionLike[];
	/** skill key to the key of its ability */
	skillAbilities: Partial<Record<SkillKeyType, AbilityKeyType>>;
	dicePools: DicePoolLike[];
	chargePools: ChargePoolLike[];
	/** by item id; an item with no entry has no cost, pools, gate or consumers, and is not active */
	itemState: Record<string, HeroItemState>;
	/** the names of the tokens that the user targets, not the hero */
	targets: string[];
	/** the damage formula of an Unarmed Strike, with its bonuses and the numbers of the hero */
	unarmedDamage: string;
	/** a roll formula with the numbers of the hero in place of its `@` references */
	formula: (text: string) => string;
	/** the Bio notes as Foundry enriches them, for the editor while it is closed */
	enrichedNotes: string;
	/** by item id, the description as Foundry enriches it; only rows that are open have one */
	enrichedDescriptions: Record<string, string>;
	/** the current user is a GM (sees the real description of an unidentified object) */
	userIsGm: boolean;
	canEditSummonImage?: boolean;
	/** the party's shared inventory, and who this user may move objects for */
	party: {
		currency: Record<string, number>;
		items: ItemLike[];
		/** other player characters, for Give to */
		characters: { id: string; name: string }[];
		/** this user may move objects off the character whose sheet is open */
		canGive: boolean;
		/** this user may move objects that are in the party inventory onto this character */
		canTake: boolean;
	};
}

export interface HeroSource {
	actor: HeroActorLike;
	context: HeroSheetContext;
}
