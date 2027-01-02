import type { ChargePoolRuleConfig } from '#utils/chargePool/chargePoolRuleConfig.js';
import type { UnusableReason } from '../actorTransformation/unusableReason.js';

type ChargePoolScope = (typeof ChargePoolRuleConfig.scopes)[number];
type ChargePoolDieSize = (typeof ChargePoolRuleConfig.dieSizes)[number];
type ChargePoolInitialMode = (typeof ChargePoolRuleConfig.initialModes)[number];
type ChargeCostMode = (typeof ChargePoolRuleConfig.costModes)[number];
/** What a Charge Consumer is spent on: a use of its own item, or a cast of a spell its item grants. */
type ChargeSpentOn = (typeof ChargePoolRuleConfig.spentOn)[number];
type ChargeRecoveryTrigger = (typeof ChargePoolRuleConfig.recoveryTriggers)[number];
type ChargeRecoveryMode = (typeof ChargePoolRuleConfig.recoveryModes)[number];
type ChargeRestType = (typeof ChargePoolRuleConfig.restTypes)[number];
type ManualAdjustMode = (typeof ChargePoolRuleConfig.recoveryModes)[number];
type NumericInput = number | string | null | undefined;

type ChargeRecoveryEntry = {
	trigger: ChargeRecoveryTrigger;
	mode: ChargeRecoveryMode;
	value: string;
	/** Optional predicate tested against the actor's domain when the trigger
	 *  fires (e.g. { self: 'raging' }). Absent or empty = always applies. */
	predicate?: Record<string, unknown>;
	/** An `add` with this flag gives temporary uses: spent first, gone when the encounter ends. */
	temporary?: boolean;
	/** No gain from a use that spends from this pool. */
	notWhenSpent?: boolean;
	/** The gain needs Feature Effects on. */
	needsFeatureEffects?: boolean;
	/** The feature that added this entry to another feature's pool. Absent for the pool's own. */
	source?: string;
};

type ChargePoolState = {
	id: string;
	identifier: string;
	scope: ChargePoolScope;
	sourceItemId: string;
	sourceItemName: string;
	label: string;
	current: number;
	max: number;
	/** How many of `current` are temporary uses. Absent means none. */
	temporary?: number;
	/**
	 * Optional die size hint for charges that represent rollable dice (e.g.
	 * Commander Combat Dice, Artificer Mana Dice). Consumers roll a die of
	 * this size at spend time. `null` means the charges are dimensionless
	 * (a pure count of uses).
	 */
	dieSize: ChargePoolDieSize | null;
	icon?: string;
	/**
	 * Display opt-out. A hidden pool is built, tracked, recovered, validated and
	 * spent exactly like a visible one; it is only left out of the readouts that
	 * present pools as the player's resources. Pools that exist purely to gate or
	 * rate-limit a feature set this so they do not read as a second budget next to
	 * the pool the player actually manages.
	 */
	hidden: boolean;
	/**
	 * Whether the pool has already taken its initial value. A pool whose maximum
	 * has never resolved above zero is not seeded yet, so it takes `initial` when
	 * the maximum first appears instead of reading a stored zero as spent. Absent
	 * on pools stored before the marker existed.
	 */
	seeded?: boolean;
	/**
	 * Promotes the pool to the sheet header alongside the other standing
	 * resources, in addition to the badge on the item that grants it. `hidden`
	 * wins: a pool left out of the readouts never reaches the header.
	 */
	showAsResource: boolean;
	/** The book gives no cap: show the count alone. */
	hideMax?: boolean;
	/** The roll window shows no generic spend row for this pool. */
	spentByFeaturesOnly?: boolean;
	recoveries: ChargeRecoveryEntry[];
};

type ChargePoolMap = Record<string, ChargePoolState>;

type ChargePoolDefinition = Omit<ChargePoolState, 'current' | 'seeded'> & {
	initial: ChargePoolInitialMode;
};

type ChargePoolRuleLike = {
	type?: string;
	disabled?: boolean;
	id?: string;
	identifier?: string;
	label?: string;
	scope?: string;
	max?: string;
	icon?: string;
	initial?: string;
	dieSize?: string | null;
	hidden?: boolean;
	showAsResource?: boolean;
	hideMax?: boolean;
	spentByFeaturesOnly?: boolean;
	recoveries?: unknown;
	/** Optional because plain objects satisfy this structural type in tests. */
	appliesTo?: () => boolean;
};

type ChargeConsumerRuleLike = {
	type?: string;
	disabled?: boolean;
	id?: string;
	identifier?: string;
	poolIdentifier?: string;
	poolScope?: string;
	costMode?: string;
	cost?: string;
	maxCost?: string;
	allowFree?: boolean;
	oncePerTurn?: boolean;
	spentOn?: ChargeSpentOn;
	/** Spent from a button on the owner's attack card, not when the item is used. */
	cardOffer?: string | null;
	/**
	 * Optional because the structural type is also satisfied by plain objects in
	 * tests; real rule instances always inherit it from the base rule class.
	 */
	appliesTo?: () => boolean;
};

type ModifyPoolRuleLike = {
	type?: string;
	disabled?: boolean;
	id?: string;
	poolType?: string;
	poolIdentifier?: string;
	dieSize?: string | null;
	maxDelta?: string | null;
	addRefills?: unknown;
	parentDocument?: { name?: string } | null;
};

type PoolMaxBonusRuleLike = {
	type?: string;
	amount: number;
	/**
	 * Optional because the structural type is also satisfied by plain objects in
	 * tests; real rule instances always inherit it from the base rule class.
	 */
	appliesToPool?: (identifier: string) => boolean;
};

type RuleLike = ChargePoolRuleLike & ChargeConsumerRuleLike & ModifyPoolRuleLike;

type RuleBackedItem = Item.Implementation & {
	unusable?: UnusableReason | null;
	rules?: Map<string, RuleLike>;
};

type CharacterActorLike = Actor.Implementation & {
	type: 'character';
	items: foundry.abstract.EmbeddedCollection<Item.Implementation, Actor.Implementation>;
	getRollData(): Record<string, unknown>;
};

type ChargeConsumerState = {
	poolId: string;
	poolIdentifier: string;
	/** A variable consumer reads this as the smallest legal spend. */
	cost: number;
	variable: boolean;
	/** Ceiling for a variable spend; `null` means the pool's current charges. */
	maxCost: number | null;
	/** The player can use the item with no charge from this consumer. */
	allowFree?: true;
	/** The use spends the item's 1/turn use. */
	oncePerTurn?: true;
};

export interface ChargeShortfall {
	poolId: string;
	label: string;
	required: number;
	available: number;
}

type ChargeContext = {
	confirmedShortfalls?: readonly ChargeShortfall[];
	isMiss?: boolean;
	isCritical?: boolean;
	/** The player ticked a use with no charge: consumers that allow it spend nothing. */
	freeUse?: boolean;
	/** A rule gives the use free of its uses: no consumer is checked or spent. */
	freeOfUses?: boolean;
	/** The use itself already gave its recoveries: this spend gives none. */
	noRecovery?: boolean;
	/** What a recovery predicate can read of this use, as the target and how it attacked. */
	recoveryDomain?: readonly string[];
	/** Pools the use already spent from, which a recovery that is not given when spent reads. */
	spentPoolIds?: readonly string[];
};

/** What a recovery reads of the use that fired it. */
type RecoveryUse = {
	domain?: readonly string[];
	spentPoolIds?: ReadonlySet<string>;
};

type ChargeValidationFailure = {
	code:
		| 'poolMissing'
		| 'insufficientCharges'
		| 'consumptionBlocked'
		| 'conflictingConsumers'
		| 'unofferableSpend'
		| 'usedThisTurn';
	poolIdentifier: string;
	poolLabel: string;
	required: number;
	available: number;
};

type ChargeConsumptionDetail = {
	/** Missing on cards made before it was recorded. */
	poolId?: string;
	poolLabel: string;
	previousValue: number;
	currentValue: number;
	maxValue: number;
	hideMax?: boolean;
	change: number;
	recovery?: {
		trigger: string;
		previousValue: number;
		newValue: number;
	};
};

/** Net charges a recovery trigger moved on one pool. */
type ChargeRecoveryGivenEntry = { poolId: string; trigger: ChargeRecoveryTrigger; change: number };
type ChargeRecoveryGiven = ChargeRecoveryGivenEntry[];

type ChargeValidationResult = {
	ok: boolean;
	failure?: ChargeValidationFailure;
	shortfalls?: ChargeShortfall[];
	consumption?: ChargeConsumptionDetail[];
	recoveryGiven?: ChargeRecoveryGiven;
};

type ChargePoolRecoveryPreview = {
	poolId: string;
	label: string;
	icon?: string;
	previousValue: number;
	newValue: number;
	maxValue: number;
	recoveredAmount: number;
};

export type {
	ChargePoolScope,
	ChargePoolDieSize,
	ChargePoolInitialMode,
	ChargeCostMode,
	ChargeRecoveryTrigger,
	ChargeRecoveryMode,
	ChargeRestType,
	ManualAdjustMode,
	NumericInput,
	ChargeRecoveryEntry,
	ChargePoolState,
	ChargePoolMap,
	ChargePoolDefinition,
	ChargePoolRuleLike,
	ChargeConsumerRuleLike,
	ModifyPoolRuleLike,
	PoolMaxBonusRuleLike,
	RuleLike,
	RuleBackedItem,
	CharacterActorLike,
	ChargeConsumerState,
	ChargeContext,
	RecoveryUse,
	ChargeValidationFailure,
	ChargeConsumptionDetail,
	ChargeValidationResult,
	ChargeRecoveryGiven,
	ChargeRecoveryGivenEntry,
	ChargePoolRecoveryPreview,
};
