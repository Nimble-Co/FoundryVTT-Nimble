import type { CostPayer } from '#types/useCost.d.ts';

/** What exceeding a declared spell cost does to the caster. */
export type OverdraftConsequence = '' | 'halfMaxHpDamage';

/** A class's declaration of what its tiered spells cost and how they resolve. */
export interface ClassSpellcastingDeclaration {
	castAtHighestTier?: boolean;
	cost?: {
		poolIdentifier?: string;
		amount?: string;
		overdraftConsequence?: OverdraftConsequence;
		overdraftMaxLevel?: number | null;
	};
}

/**
 * The structural slice of an actor the spell cost functions read and write.
 * Kept separate from `CharacterActorLike` so callers with a partial actor (and
 * tests) can satisfy it without a full document.
 */
export interface SpellCostActorLike {
	/** The actor type: a monster pays no spell cost. */
	type?: string;
	levels?: { character?: number; classes?: Record<string, number> };
	/** `identifier` is the item document's getter, which falls back to the name slug. */
	items?: {
		contents?: Array<{
			id?: string | null;
			type?: string;
			identifier?: string;
			system?: unknown;
			rules?: unknown;
		}>;
	};
	/** Read when a declared cost amount is a formula. */
	getRollData?: () => Record<string, unknown>;
	/** The prepared rules; a `freeSpellCost` rule makes a pool cost free. */
	rules?: unknown;
	system?: {
		resources?: {
			mana?: { current?: number; max?: number; baseMax?: number };
			highestUnlockedSpellTier?: number | null;
		};
		attributes?: { hp?: { max?: number } };
	};
	update?: (changes: Record<string, unknown>) => Promise<unknown>;
	applyDamage?: (damage: number) => Promise<void>;
}

/** The structural slice of a spell the cost functions read. */
/** A caster both the spell cost functions and the cost ledger can read and write. */
export type CastCostPayer = SpellCostActorLike & NonNullable<CostPayer>;

export interface SpellLike {
	system?: { tier?: number; scaling?: { mode?: string } | null; classes?: string[] };
	/** A Granted Spell links to its grant here. */
	flags?: Record<string, Record<string, unknown> | undefined> | null;
}

/** The upcast selection a dialog would have returned. */
export interface UpcastSelection {
	/**
	 * The tier the spell resolves at. Named for the default rule, where a tier
	 * costs that much mana; a class paying from a pool spends its declared
	 * amount instead and this still carries the tier.
	 */
	manaToSpend: number;
	choiceIndex?: number;
}

/** What a single cast costs the caster. */
export type ResolvedSpellCost =
	| { type: 'none' }
	| { type: 'mana'; amount: number }
	| {
			type: 'pool';
			poolIdentifier: string;
			poolLabel: string;
			amount: number;
			overdraftConsequence: OverdraftConsequence;
			/**
			 * True when the caster's level in the declaring class is past the
			 * level at which the declared consequence applies automatically. The
			 * overdraw is still permitted; nothing is applied for it, because the
			 * rule that replaces it is not automated.
			 */
			overdraftResolvedAtTable: boolean;
	  };

export interface SpellCostFailure {
	code: 'poolMissing' | 'insufficientCharges' | 'insufficientMana';
	/** For a mana cost, the identifier and label are both `mana`. */
	poolIdentifier: string;
	poolLabel: string;
	required: number;
	available: number;
}

/** The result of checking a cost, and of paying one: the two report alike. */
export interface SpellCostOutcome {
	ok: boolean;
	overdrawn: boolean;
	/** The pool's current value when the cast would overdraw it. */
	available?: number;
	failure?: SpellCostFailure;
	/** What the spend took from Mana or the pool. Absent when nothing was taken. */
	spent?: number;
}

/** The limit of one cast: a free use with Free of Unlocked tier ignores the unlocked tier. */
export interface CastTierOptions {
	ignoresUnlockedTier?: boolean;
}
