import type { AnyObject, FixedInstanceType } from 'fvtt-types/utils';
import type { AttackOutcomeSources } from '#types/attackOutcome.d.ts';
import type { ConditionRollMode } from '#types/conditionRollMode.d.ts';
import type { CritDiceLine, CritDiceSpec } from '#types/critDice.d.ts';
import type { DamagePart } from '#types/damagePart.d.ts';
import type { DualWieldWeapon, DualWieldWeaponSelf } from '#types/dualWield.d.ts';
import type { InexactPartial } from '#types/utils.js';
import { getPrimaryDieDiceOptions } from '../integrations/diceSoNice.js';
import type { AttackOrigin } from '../utils/damage/attackOrigin.js';
import { DEFAULT_MISS_THRESHOLD } from '../utils/damage/missThreshold.js';
import { critDiceLinesOf, dieRoleOf } from './critDiceLines.js';
import {
	addCritDice,
	addCritDiceTo,
	critDiceKeys,
	dropCritDice,
	makeVicious,
	replaceCritDieWithD20,
	restoreRoleDice,
	setRoleDiceToMax,
	settleCritDice,
} from './critDiceTerms.js';
import { critFaceOf } from './critFace.js';
import {
	applyKeep,
	getNimbleMods,
	NIMBLE_MODS,
	nimbleModsFromModifiers,
} from './nimbleDieModifiers.js';
import { type ExplosionStyle, type KeptDieBonus, modifierExplosionStyle } from './oneDieReroll.js';
import { PrimaryDie } from './terms/PrimaryDie.js';

const Terms = foundry.dice.terms;

/** Why a minion pool die deals no damage: the roll mode removed it, or it missed. */
type MinionPoolOut = 'rollMode' | 'miss';
type MinionPoolResult = foundry.dice.terms.DiceTerm.Result & { minionOut?: MinionPoolOut };

declare namespace DamageRoll {
	/** Roll data for damage rolls. */
	interface Data extends Record<string, number | string | boolean | object | null> {}

	/** Configuration options for damage rolls. */
	interface Options extends foundry.dice.Roll.Options {
		/** Whether this roll can score a critical hit (exploding die). */
		canCrit: boolean;
		/** Whether this roll can miss based on the primary die. */
		canMiss: boolean;
		/**
		 * A Multi-target Attack (Core:1403): one roll for two or more targets. It
		 * cannot crit or miss, but keeps a Primary Die for rerolls and changes.
		 */
		multiTarget?: boolean;
		/** What a Multi-target Attack gave up, as it was when rolled. */
		multiTargetDetail?: { targets: number; couldCrit: boolean; couldMiss: boolean };
		/** The lowest kept Primary Die face that is a crit. Defaults to the max. */
		criticalThreshold?: number;
		/**
		 * A crit without the max (Forced Crit): `always` also on a 1, so the roll
		 * cannot miss; `onHit` on any face that is not a miss. The kept face stays,
		 * and the crit rolls the Primary Die again.
		 */
		forcedCrit?: 'always' | 'onHit';
		/** The `onHit` Forced Crit comes from `anyDieCrits`, so a new roll works it out again. */
		forcedCritFromDice?: boolean;
		/** Crit on this many faces less than the max, on the Primary Die's kept face only. */
		critRange?: number;
		/** This weapon and the other one, on a dual wield attack. */
		dualWieldSelf?: DualWieldWeaponSelf;
		dualWieldOther?: DualWieldWeapon;
		/** The feature the attack was made through. */
		origin?: AttackOrigin;
		/** @deprecated The origin identifier of an attack rolled before `origin`. */
		offerSource?: string;
		/** Any die of the roll at its max makes the roll a crit on a hit. */
		anyDieCrits?: boolean;
		/**
		 * No die is rolled: every die gives its max. `crit` is a hit and a crit with
		 * no crit dice; `hit` cannot crit. Neither can miss, except by `forceMiss`.
		 */
		maxDamage?: 'hit' | 'crit';
		/** The formula is a kept amount, in place of a roll. A hit, with no crit. */
		fixedAmount?: boolean;
		/** Dice a crit adds as a line of their own. They do not explode and are not Vicious. */
		critDice?: CritDiceSpec[];
		/** The first crit die of a crit is a d20. A 20 goes on with the die of the attack. */
		critD20?: boolean;
		/** The features that changed how the roll is read, for the card's tags. */
		outcomeSources?: Partial<AttackOutcomeSources>;
		/** The parts features added to the roll, for the card's damage box. */
		damageParts?: DamagePart[];
		/** The damage type for this roll (e.g., "fire", "slashing"). */
		damageType?: string;
		/**
		 * The highest primary-die result that counts as a miss. Defaults to 1.
		 * Raised by target-side incoming-attack rules. Only consulted when
		 * `canMiss`.
		 */
		missThreshold?: number;
		/** The roll mode: positive for advantage, negative for disadvantage, 0 for normal. */
		rollMode: number;
		/**
		 * Optional list of advantage/disadvantage source contributions. If provided,
		 * the engine sums them to compute a net rollMode (Phase -1: source aggregation).
		 * Each entry is a signed integer: +1 per advantage source, -1 per disadvantage.
		 * The aggregated net is written to `netRollMode` and overrides `rollMode`.
		 */
		rollModeSources?: number[];
		/** The conditions that changed the roll mode, for the card. */
		conditionRollModes?: ConditionRollMode[];
		/** Net rollMode after summing rollModeSources (computed; do not set manually). */
		netRollMode?: number;
		/**
		 * Force the roll to resolve as a miss regardless of the primary die,
		 * overriding `canMiss: false`. Set by target-side incoming-attack rules
		 * ("the attack misses" beats attacker-side "cannot miss").
		 */
		forceMiss?: boolean;
		/**
		 * With more than one die, each die the roll adds is one minion's Primary Die:
		 * each takes the Primary Die changes, the roll mode adds or removes dice for
		 * the whole pool, a die that misses deals no damage, and the roll misses only
		 * when every die misses.
		 */
		minionPool?: boolean;
		/** A predetermined value for the primary die result. */
		primaryDieValue: number;
		/** A modifier to add to the primary die result. */
		primaryDieModifier: number;
		/** The primary die roll before primaryDieModifier was added (computed; do not set manually). */
		primaryDieBaseResult?: number;
		/**
		 * The kept Primary Die face holds no primaryDieModifier, as a change set
		 * it as the final face (computed; do not set manually). A new roll of the
		 * die gets the modifier again.
		 */
		primaryDieBonusOff?: boolean;
		/**
		 * Whether the primary die's base result contributes to damage.
		 * When false, the primary die is used only for hit/miss/crit detection,
		 * and its base value is excluded from damage (explosions still count).
		 * Default: true
		 */
		primaryDieAsDamage?: boolean;
		/**
		 * Explosion behavior for crit dice.
		 * - 'none'     — crit detected, no continuation dice rolled
		 * - 'standard' — Foundry's native `x` modifier chain
		 * - 'vicious'  — roll 2 dice on crit, left can chain
		 * Default: 'standard'
		 */
		explosionStyle?: 'none' | 'standard' | 'vicious';
		/**
		 * When true, the primary die is the highest-value result in the pool,
		 * not the leftmost. Driven by the Brutal monster trait (GM:1894).
		 * Set by ItemActivationManager from actor traits — not baked into formulas.
		 * Default: false
		 */
		brutalPrimary?: boolean;
		/**
		 * @deprecated Use `explosionStyle: 'vicious'` instead. Translated to
		 *   `explosionStyle` by the constructor shim for back-compat.
		 */
		isVicious?: boolean;
	}

	/** Data structure for serializing/deserializing a DamageRoll. */
	interface SerializedData {
		formula: string;
		terms?: foundry.dice.Roll.Data['terms'] | foundry.dice.terms.RollTerm[] | object[];
		results?: Array<number | string>;
		total?: number | null;
		class?: string;
		data?: Data;
		options?:
			| (Partial<Options> & { isCritical?: boolean; isMiss?: boolean })
			| Record<string, boolean | number | string | null | undefined>
			| null;
		originalFormula?: string;
		evaluated?: boolean;
		isCritical?: boolean;
		isMiss?: boolean;
		critCount?: number;
		_total?: number;
		_formula?: string;
		excludedPrimaryDieValue?: number;
	}

	/**
	 * Represents an evaluated DamageRoll with guaranteed total value.
	 * @template T - The DamageRoll type being evaluated.
	 */
	type Evaluated<T extends DamageRoll> = T & {
		_evaluated: true;
		_total: number;
		get total(): number;
	};
}

/**
 * A specialized roll class for handling damage calculations in the Nimble system.
 *
 * DamageRoll extends Foundry's Roll class with support for:
 * - Critical hit detection via exploding primary dice
 * - Miss detection against a configurable primary-die threshold
 * - Advantage/disadvantage on damage (roll multiple primary dice, keep highest/lowest)
 * - Automatic separation and tracking of the "primary die" from the formula
 *
 * The primary die is the first die term in the formula and determines critical/miss status.
 * When the primary die explodes (rolls max value), the roll is a critical hit.
 * When the primary die rolls at or below the miss threshold, the roll is a miss.
 *
 * @extends {foundry.dice.Roll<DamageRoll.Data>}
 *
 * @example
 * ```typescript
 * const roll = new DamageRoll("2d6+3", actorData, { canCrit: true, canMiss: true, rollMode: 0 });
 * await roll.evaluate();
 * if (roll.isCritical) console.log("Critical hit!");
 * if (roll.isMiss) console.log("Miss!");
 * ```
 */
class DamageRoll extends foundry.dice.Roll<DamageRoll.Data> {
	declare options: DamageRoll.Options;

	/** Whether this roll resulted in a critical hit. Undefined until evaluated. */
	isCritical: undefined | boolean = undefined;

	/** Whether this roll resulted in a miss. Undefined until evaluated. */
	isMiss: undefined | boolean = undefined;

	/** Number of crit-capable dice that rolled max. 0 until evaluated. */
	critCount: number = 0;

	/** The original formula before preprocessing (e.g., before primary die extraction). */
	originalFormula: string;

	/**
	 * The primary die term used for crit/miss detection and rules-level value reads.
	 *
	 * **Reading the primary die value (stable API):**
	 * ```typescript
	 * const value = roll.primaryDieValue;          // convenience getter
	 * const faces = roll.primaryDie?.faces;
	 * ```
	 *
	 * In legacy mode: a PrimaryDie instance (leftmost, extracted from formula).
	 * In modifier-mode: the leftmost Die tagged `c`/`cv`, or the highest-value
	 * die if `brutalPrimary` is active, falling back to leftmost Die overall.
	 */
	primaryDie: PrimaryDie | foundry.dice.terms.Die | undefined = undefined;

	/** No die was rolled: the roll has max damage. */
	get noDice(): boolean {
		return this.options.maxDamage !== undefined || this.options.fixedAmount === true;
	}

	/** The kept value of the primary die after evaluation. Undefined if unevaluated. */
	get primaryDieValue(): number | undefined {
		const die = this.primaryDie;
		if (!die) return undefined;
		if (this.options.brutalPrimary) {
			// Brutal: the "primary" value is the highest active non-discarded result
			let max = -1;
			for (const r of die.results) {
				if (r.active && !r.discarded && r.result > max) {
					max = r.result;
				}
			}
			return max >= 0 ? max : undefined;
		}
		return die.results.find((r) => r.active && !r.discarded)?.result;
	}

	/**
	 * Whether this roll uses per-die modifier dispatch (modifier-mode).
	 * True when the formula contains Nimble die modifiers (`c`, `cv`, `v`, `n`).
	 * When true, `_extractPrimaryDie` is skipped and crit/miss detection uses
	 * per-die metadata instead of PrimaryDie.
	 */
	modifierMode: boolean = false;

	override _formula: string = '';

	/**
	 * The base value of the primary die that was excluded from damage
	 * (only set when primaryDieAsDamage is false)
	 */
	excludedPrimaryDieValue: number = 0;

	/*
	 * Creates a new DamageRoll instance.
	 *
	 * @param formula - The dice formula for the damage roll (e.g., "2d6+3").
	 * @param data - Roll data containing actor/item attributes for formula resolution.
	 * @param options - Configuration options including critical/miss settings and roll mode.
	 */
	constructor(formula: string, data: DamageRoll.Data = {}, options?: DamageRoll.Options) {
		super(formula, data, options);

		// Setup Defaults
		this.options.canCrit ??= true;
		this.options.canMiss ??= true;
		this.options.rollMode ??= 0;
		if (this.options.maxDamage) {
			this.options.canMiss = false;
			this.options.canCrit = this.options.maxDamage === 'crit';
		}

		// Aggregate multiple adv/dis sources into a single net rollMode.
		// Per Nimble rules, advantage and disadvantage cancel 1-for-1.
		// If callers supply rollModeSources, sum them to compute the net;
		// single-source callers keep using the scalar rollMode unchanged.
		if (Array.isArray(this.options.rollModeSources)) {
			const net = this.options.rollModeSources.reduce(
				(sum, n) => sum + (Number.isFinite(n) ? n : 0),
				0,
			);
			this.options.netRollMode = net;
			this.options.rollMode = net;
		} else {
			this.options.netRollMode = this.options.rollMode;
		}
		this.options.primaryDieAsDamage ??= true;

		// Normalize explosion style. Explicit explosionStyle wins over legacy isVicious.
		if (this.options.explosionStyle === undefined) {
			this.options.explosionStyle = this.options.isVicious ? 'vicious' : 'standard';
		}

		this.originalFormula = formula;
		this._formula = formula;

		if (!this.options.canCrit) this.isCritical = false;
		if (!this.options.canMiss) this.isMiss = false;

		this._preProcessFormula(
			formula,
			this.data ?? ({} as DamageRoll.Data),
			(this.options ?? {}) as DamageRoll.Options,
		);
	}

	/** A kept die of the roll, not a crit die, is at its max. */
	get anyDieAtMax(): boolean {
		return this.terms.some(
			(term) =>
				term instanceof Terms.Die &&
				!dieRoleOf(term) &&
				term.results.some(
					(r, index) =>
						index < (Number(term.number) || 1) &&
						r.active &&
						!r.discarded &&
						r.result === term.faces,
				),
		);
	}

	/** ------------------------------------------------------ */
	/**                Modifier-Mode Detection                */
	/** ------------------------------------------------------ */

	/** Nimble modifier tokens that trigger modifier-mode when present on any Die term. */
	private static readonly NIMBLE_MODIFIER_TOKENS = new Set(['c', 'cv', 'v', 'n']);

	/** Matches `khn` / `kln` with an optional positive integer count (e.g. `khn`, `kln3`). */
	private static readonly NIMBLE_KEEP_MODIFIER_RE = /^(?:khn|kln)\d*$/;

	/**
	 * Check whether any Die term in `this.terms` carries a Nimble modifier.
	 * If so, the roll enters modifier-mode and skips PrimaryDie extraction.
	 *
	 * Recognises both the metadata modifiers (`c`/`cv`/`v`/`n`) and the keep
	 * modifiers (`khn`/`kln`, with optional count). A bare `khn`/`kln` formula
	 * (e.g. `2d20khn` for initiative-with-advantage) must skip primary-die
	 * extraction — otherwise the legacy path splits it into a PrimaryDie plus
	 * leftover Die and sums them, which is wrong for advantage/disadvantage.
	 */
	private _hasNimbleModifiers(): boolean {
		for (const term of this.terms) {
			if (!(term instanceof Terms.Die)) continue;
			if (!Array.isArray(term.modifiers)) continue;
			for (const m of term.modifiers) {
				if (DamageRoll.NIMBLE_MODIFIER_TOKENS.has(m)) return true;
				if (DamageRoll.NIMBLE_KEEP_MODIFIER_RE.test(m)) return true;
			}
		}
		return false;
	}

	/** ------------------------------------------------------ */
	/**                  Data Prep Helpers                     */
	/** ------------------------------------------------------ */

	/**
	 * Adds extra dice and a keep modifier based on rollMode:
	 * - Positive rollMode (advantage): adds dice and keeps highest N (original count)
	 * - Negative rollMode (disadvantage): adds dice and keeps lowest N (original count)
	 *
	 * @param dieTerm - The die term to modify.
	 * @param rollMode - Positive for advantage, negative for disadvantage.
	 * @param keepCount - Number of dice to keep (defaults to original die count).
	 */
	private _applyRollMode(
		dieTerm: foundry.dice.terms.Die,
		rollMode: number,
		keepCount?: number,
	): void {
		if (!rollMode) return;

		const originalCount = dieTerm.number ?? 1;
		const keep = keepCount ?? originalCount;

		dieTerm.number = originalCount + Math.abs(rollMode);
		if (!dieTerm.modifiers) dieTerm.modifiers = [];

		// Use Nimble's custom keep-modifiers (`khn`/`kln`) which enforce
		// leftmost-on-tie discarding. Registered as Foundry Die modifiers
		// in `nimbleDieModifiers.ts` at system init.
		if (rollMode > 0) {
			dieTerm.modifiers.push(keep === 1 ? 'khn' : `khn${keep}`);
		} else {
			dieTerm.modifiers.push(keep === 1 ? 'kln' : `kln${keep}`);
		}
	}

	/**
	 * Extracts and configures a primary die from the first die term.
	 *
	 * The primary die is used for critical hit and miss detection. It is configured with:
	 * - Explosion modifier ('x') for critical detection if canCrit is true
	 * - Keep highest ('khn') or keep lowest ('kln') Nimble modifiers based on rollMode
	 *
	 * @param options - Roll options containing canCrit, canMiss, rollMode, and preset values.
	 */
	private _extractPrimaryDie(options: DamageRoll.Options): void {
		const { rollMode = 0 } = options;
		const explosionStyle = options.explosionStyle ?? 'standard';
		const isVicious = explosionStyle === 'vicious';
		const shouldExplode = options.canCrit;
		const firstDieTerm = this.terms.find((t) => t instanceof Terms.Die);

		if (!firstDieTerm) return;

		const { number = 1, faces } = firstDieTerm;
		const diceSoNiceOptions = getPrimaryDieDiceOptions();
		let primaryTerm: PrimaryDie;

		if (DamageRoll._wantsMinionPool(options)) {
			const poolDieCount = this._minionPoolTerms().reduce(
				(sum, term) => sum + (term.number ?? 1),
				0,
			);
			if (poolDieCount > 1) {
				this._extractMinionPool(options);
				return;
			}
		}

		if (number > 1) {
			// Multi-die formula: extract one die as primary, leave rest as damage
			firstDieTerm.number = (number ?? 1) - 1;

			const operatorTerm = new Terms.OperatorTerm({ operator: '+' });
			this.terms.unshift(operatorTerm);

			primaryTerm = new PrimaryDie({
				number: 1,
				faces: faces ?? 6,
				modifiers: [],
				options: {
					flavor: 'Primary Die',
					isVicious,
					missThreshold: options.missThreshold,
					...this._critFaceOptions(options),
					...diceSoNiceOptions,
				},
			});

			// Apply advantage/disadvantage to primary die only (keeps 1)
			this._applyRollMode(primaryTerm, rollMode, 1);

			// Only add explosion modifier for non-vicious weapons
			// Vicious weapons handle explosion manually after evaluation to avoid preemptive rolls
			if (shouldExplode && explosionStyle === 'standard') primaryTerm.modifiers.push('x');

			this.terms.unshift(primaryTerm);
			this._applyPrimaryDiePresets(primaryTerm, options);
		} else {
			// Single-die formula: convert to PrimaryDie
			primaryTerm = new PrimaryDie({
				number: 1,
				faces: firstDieTerm.faces ?? 6,
				modifiers: [],
				options: {
					isVicious,
					missThreshold: options.missThreshold,
					...this._critFaceOptions(options),
					...diceSoNiceOptions,
				},
			});

			// Apply advantage/disadvantage (keeps 1)
			this._applyRollMode(primaryTerm, rollMode, 1);

			// Only add explosion modifier for non-vicious weapons
			// Vicious weapons handle explosion manually after evaluation to avoid preemptive rolls
			if (shouldExplode && explosionStyle === 'standard') primaryTerm.modifiers.push('x');

			const idx = this.terms.findIndex((t) => t instanceof Terms.Die);
			if (idx !== -1) this.terms[idx] = primaryTerm;

			this._applyPrimaryDiePresets(primaryTerm, options);
		}

		this.primaryDie = primaryTerm;
	}

	private static _wantsMinionPool(options: DamageRoll.Options): boolean {
		return !!options.minionPool && !!options.canMiss;
	}

	/** The roll split into a minion pool: more than one Primary Die. */
	private get _isMinionPool(): boolean {
		return (
			DamageRoll._wantsMinionPool(this.options) &&
			this.terms.filter((term) => term instanceof PrimaryDie).length > 1
		);
	}

	/** A pool die that was out counts again, until the pool settles again. */
	private _restorePoolDie(die: PrimaryDie): void {
		for (const result of die.results as MinionPoolResult[]) {
			if (!result.minionOut) continue;
			delete result.minionOut;
			result.active = true;
			result.discarded = false;
		}
	}

	private _isPoolDie(term: unknown): term is PrimaryDie & { faces: number } {
		return this._isMinionPool && term instanceof PrimaryDie && typeof term.faces === 'number';
	}

	/**
	 * Each die of a minion pool, as the index of its term and of the result it
	 * keeps, a die that missed too; none for another roll.
	 */
	minionPoolDieRefs(): Array<{ term: number; result: number }> {
		if (!this._isMinionPool) return [];
		return this.terms.flatMap((term, index) => {
			if (!(term instanceof PrimaryDie)) return [];
			const at = (term.results as MinionPoolResult[]).findIndex(
				(r) => r.minionOut === 'miss' || (r.active && !r.discarded),
			);
			return at === -1 ? [] : [{ term: index, result: at }];
		});
	}

	/** A die of `term` is about to change: a pool die that was out counts again. */
	beforeDieChange(term: unknown): void {
		if (this._isPoolDie(term)) this._restorePoolDie(term);
	}

	/** A minion pool die got a new face; `base` is that face before the bonus. */
	private _setPoolDieBase(term: PrimaryDie, base: number): void {
		if (!(Number(this.options.primaryDieModifier) || 0)) return;
		term.options.rolledFace = base;
		if (term !== this.primaryDie) return;
		if (this.options.primaryDieValue && this.options.primaryDieValue !== base) {
			delete (this.options as Partial<DamageRoll.Options>).primaryDieValue;
		}
		this.options.primaryDieBaseResult = base;
	}

	/** The dice a minion pool splits: each die term added to the roll. */
	private _minionPoolTerms(): foundry.dice.terms.Die[] {
		return this.terms.filter(
			(term, index): term is foundry.dice.terms.Die =>
				term instanceof Terms.Die &&
				(index === 0 ||
					(this.terms[index - 1] instanceof Terms.OperatorTerm &&
						(this.terms[index - 1] as foundry.dice.terms.OperatorTerm).operator === '+')),
		);
	}

	/**
	 * One Primary Die per die of each die term the roll adds, joined with `+`, and one
	 * more die of the first size for each step of the roll mode.
	 */
	private _extractMinionPool(options: DamageRoll.Options): void {
		const terms = this._minionPoolTerms();
		let made = 0;
		const poolDie = (faces: number) => {
			const first = made === 0;
			made += 1;
			const die = new PrimaryDie({
				number: 1,
				faces,
				modifiers: [],
				options: {
					flavor: 'Primary Die',
					missThreshold: options.missThreshold,
					...getPrimaryDieDiceOptions(),
				},
			});
			this._applyPrimaryDiePresets(die, first ? options : { ...options, primaryDieValue: 0 });
			return die;
		};
		const joined = (dice: PrimaryDie[]) =>
			dice.flatMap((die, index) =>
				index === 0 ? [die] : [new Terms.OperatorTerm({ operator: '+' }), die],
			);

		const dice: PrimaryDie[] = [];
		terms.forEach((term, termIndex) => {
			const termDice = Array.from({ length: term.number ?? 1 }, () => poolDie(term.faces ?? 6));
			const extra =
				termIndex === terms.length - 1
					? Array.from({ length: Math.abs(options.rollMode ?? 0) }, () =>
							poolDie(terms[0].faces ?? 6),
						)
					: [];
			dice.push(...termDice, ...extra);
			this.terms.splice(this.terms.indexOf(term), 1, ...joined([...termDice, ...extra]));
		});
		this.primaryDie = dice[0];
	}

	/**
	 * Settles a minion pool: the roll mode removes the lowest dice (advantage) or the
	 * highest (disadvantage), the leftmost first on a tie; a die that misses deals no
	 * damage; the roll misses when every die misses. Run again after a die changes,
	 * so a die marked before is read anew.
	 */
	private _finalizeMinionPool(): void {
		const dice = this.terms.filter((t): t is PrimaryDie => t instanceof PrimaryDie);
		const resultsOf = (die: PrimaryDie) => die.results as MinionPoolResult[];
		const markOut = (die: PrimaryDie, why: MinionPoolOut) => {
			for (const result of resultsOf(die)) {
				if (!result.active || result.discarded) continue;
				result.minionOut = why;
				result.active = false;
				result.discarded = true;
			}
		};

		for (const die of dice) this._restorePoolDie(die);

		const rollMode = this.options.rollMode ?? 0;
		const faceOf = (die: PrimaryDie) => resultsOf(die).find((r) => r.active)?.result ?? 0;
		const removed = dice
			.map((die, index) => ({ die, index, face: faceOf(die) }))
			.sort((a, b) => (rollMode > 0 ? a.face - b.face : b.face - a.face) || a.index - b.index)
			.slice(0, Math.abs(rollMode))
			.map(({ die }) => die);
		for (const die of removed) markOut(die, 'rollMode');

		let hits = 0;
		for (const die of dice) {
			if (removed.includes(die)) continue;
			if (die.isMiss) markOut(die, 'miss');
			else hits += 1;
		}
		this.isCritical = false;
		this.critCount = 0;
		this.isMiss = hits === 0;
		this._recalculateTotal();
	}

	/** The options that lower the crit face. A roll that cannot crit keeps the max. */
	private _critFaceOptions(
		options: DamageRoll.Options,
	): Partial<
		Pick<DamageRoll.Options, 'criticalThreshold' | 'critRange' | 'forcedCrit' | 'canMiss'>
	> {
		if (!options.canCrit) return {};
		return {
			criticalThreshold: options.criticalThreshold,
			critRange: options.critRange,
			forcedCrit: options.forcedCrit,
			canMiss: options.canMiss,
		};
	}

	/**
	 * With `anyDieCrits`, a die other than the kept Primary Die at its max makes
	 * the roll a crit on a hit, as a Forced Crit that applies on a hit.
	 */
	private _applyAnyDieCrits(): void {
		if (!this.options.canCrit || !this.options.anyDieCrits) return;
		if (this.options.forcedCrit === 'always') return;
		if (!this.anyDieAtMax) return;
		if (!this.options.forcedCrit) this.options.forcedCritFromDice = true;
		this.options.forcedCrit = 'onHit';
		const primary = this.terms.find((t) => t instanceof PrimaryDie);
		if (primary) primary.options.forcedCrit = 'onHit';
	}

	/** A die of the roll changed: the Forced Crit that came from a die at its max is read again. */
	private _readAnyDieCritsAgain(): void {
		if (!this.options.anyDieCrits) return;
		if (this.options.forcedCritFromDice) {
			delete this.options.forcedCritFromDice;
			delete this.options.forcedCrit;
			const primary = this.terms.find((t) => t instanceof PrimaryDie);
			if (primary) delete primary.options.forcedCrit;
		}
		this._applyAnyDieCrits();
		if (this.options.forcedCrit) return;

		// Its crit dice go first: one at its max would read as a crit.
		const primary = this.terms.find((t) => t instanceof PrimaryDie);
		if (!primary) return;
		const pool = Number(primary.number) || 1;
		const kept = primary.results.find((r, index) => index < pool && r.active && !r.discarded);
		if (kept?.exploded && kept.result < primary.critFace) {
			primary.results.length = pool;
			kept.exploded = false;
			this.resetFormula();
		}
	}

	/** What the crit dice of this roll came to. */
	get critDiceTotal(): number {
		let total = critDiceLinesOf(this.terms).reduce((sum, line) => sum + line.total, 0);
		for (const term of this.terms) {
			if (!(term instanceof Terms.Die)) continue;
			const pool = Number(term.number) || 1;
			term.results.slice(pool).forEach((result) => {
				if (result.active && !result.discarded) total += result.result;
			});
		}
		return total;
	}

	/** Roll the Primary Die's crit dice when an any-die crit came. */
	private async _settleAnyDieCritDice(): Promise<number[]> {
		if (!this.options.anyDieCrits || this.modifierMode) return [];
		const primary = this.terms.find((t) => t instanceof PrimaryDie);
		if (!primary) return [];
		const pool = Number(primary.number) || 1;
		const kept = primary.results.find((r, index) => index < pool && r.active && !r.discarded);
		if (!kept) return [];

		const before = primary.results.length;
		if (this.isCritical && !kept.exploded) {
			if (this.options.explosionStyle === 'vicious') await this._evaluateViciousExplosion(primary);
			else if (this.options.explosionStyle === 'standard') await this._rollCritDice(primary);
			this.refreshOutcome();
			return primary.results.slice(before).map((r) => r.result);
		}
		return [];
	}

	/**
	 * Apply primaryDieValue / primaryDieModifier presets to the primary die.
	 * The modifier goes on the face the die keeps (see `PrimaryDie`), so it can
	 * make a crit or lift a miss. Foundry still rolls the die unless a value is set.
	 *
	 * @param primaryTerm - The primary die to configure.
	 * @param options - Roll options containing primaryDieValue and primaryDieModifier.
	 */
	private _applyPrimaryDiePresets(primaryTerm: PrimaryDie, options: DamageRoll.Options): void {
		const { primaryDieValue } = options;
		const primaryDieModifier = Math.trunc(Number(options.primaryDieModifier) || 0);
		if (DamageRoll.rebuilding || typeof primaryTerm.faces !== 'number') return;

		if (primaryDieModifier) primaryTerm.options.faceBonus = primaryDieModifier;
		if (!primaryDieValue) return;

		// The set value applies to the die that stays, so the pool is rolled and dropped here.
		const poolSize = Math.max(1, Number(primaryTerm.number) || 1);
		const results: foundry.dice.terms.DiceTerm.Result[] = Array.from({ length: poolSize }, () => ({
			result: primaryTerm.randomFace(),
			active: true,
		}));
		if (poolSize > 1) {
			const keepHighest = primaryTerm.modifiers.some((modifier) => modifier.startsWith('khn'));
			applyKeep(results, 1, keepHighest);
			primaryTerm.options.keepResolved = true;
		}

		const kept = results.find((result) => result.active) ?? results[0];
		kept.result = primaryDieValue;
		primaryTerm.results = results;
	}

	/**
	 * Pre-processes the formula, partitioning it into a primary pool (PrimaryDie
	 * term) plus bonus dice when crit/miss detection is needed, or applying
	 * adv/dis directly to the first die term in the AoE fallback case.
	 *
	 * If the formula already contains Nimble die modifiers (`c`, `cv`, `v`, `n`),
	 * the roll enters modifier-mode: PrimaryDie extraction is skipped, and
	 * crit/miss detection is deferred to per-die dispatch in `_evaluate`.
	 *
	 * @param _formula - The original dice formula (unused, kept for signature compatibility).
	 * @param _data - Roll data (unused, kept for signature compatibility).
	 * @param options - Roll options containing canCrit, canMiss, and rollMode settings.
	 */
	_preProcessFormula(_formula: string, _data: DamageRoll.Data, options: DamageRoll.Options) {
		if (options.maxDamage) {
			for (const term of this.terms) {
				if (term instanceof Terms.Die) term.modifiers = [];
			}
			this.resetFormula();
			return;
		}

		// ── Modifier-mode: formula already carries Nimble modifiers ──
		if (this._hasNimbleModifiers()) {
			this.modifierMode = true;
			// Apply rollMode (advantage/disadvantage) to the first die term
			// even in modifier-mode — it's orthogonal to crit/miss detection.
			const { rollMode = 0 } = options;
			if (rollMode) {
				const firstDieTerm = this.terms.find((t) => t instanceof Terms.Die);
				if (firstDieTerm) {
					this._applyRollMode(firstDieTerm, rollMode);
				}
			}
			// The `c` handler adds `x` too late for Foundry to run it.
			if (options.canCrit !== false) {
				for (const term of this.terms) {
					if (!(term instanceof Terms.Die)) continue;
					if (term.modifiers.includes('c') && !term.modifiers.includes('x'))
						term.modifiers.push('x');
				}
			}
			this.resetFormula();
			return;
		}

		// ── Legacy path: no Nimble modifiers in formula ──
		const { rollMode = 0 } = options;
		const needsPrimaryDie = options.canCrit || options.canMiss || options.multiTarget === true;

		if (!needsPrimaryDie && !rollMode) return;

		const firstDieTerm = this.terms.find((t) => t instanceof Terms.Die);
		if (!firstDieTerm) return;

		if (needsPrimaryDie) {
			// Extract primary die for crit/miss detection
			this._extractPrimaryDie(options);
		} else if (rollMode) {
			// AoE case: apply advantage/disadvantage to entire first die term
			// 2d8 with advantage → 3d8khn2
			this._applyRollMode(firstDieTerm, rollMode);
		}

		this.resetFormula();
	}

	/** ------------------------------------------------------ */
	/**                       Helpers                          */
	/** ------------------------------------------------------ */

	/**
	 * Updates the face count of the primary die term.
	 *
	 * Use this method to change the primary die size after roll creation
	 * (e.g., when a feature modifies the damage die).
	 *
	 * @param dieSize - The new number of faces for the primary die (e.g., 8 for a d8).
	 */
	updatePrimaryTerm(dieSize: number) {
		if (!this.primaryDie) return;

		const primaryTerm = this.terms.find((t) => t instanceof PrimaryDie);
		if (!primaryTerm) {
			ui.notifications?.error(`No primary die term found in roll ${this.formula}`);
			return;
		}

		primaryTerm.faces = dieSize;
		this.primaryDie = primaryTerm;
		this.resetFormula();
	}

	/** ------------------------------------------------------ */
	/**                       Overrides                        */
	/** ------------------------------------------------------ */

	/**
	 * Evaluates the roll and determines critical/miss status.
	 *
	 * After evaluation, checks the primary die's results to determine:
	 * - `isCritical`: true if the primary die exploded (rolled max value)
	 * - `isMiss`: true if the primary die rolled at or below the miss threshold
	 *
	 * For vicious weapons, explosion dice are rolled manually after the initial roll
	 * to avoid preemptive rolling that would show in visual dice mods like Dice So Nice.
	 *
	 * @param options - Evaluation options passed to the parent Roll class.
	 * @returns The evaluated roll with isCritical and isMiss populated.
	 */
	override async _evaluate(
		options?: InexactPartial<foundry.dice.Roll.Options>,
	): Promise<DamageRoll.Evaluated<this>> {
		if (this.options.maxDamage) {
			await super._evaluate({ ...options, maximize: true } as never);
			this._finalizeMaxDamage();
			return this as DamageRoll.Evaluated<this>;
		}

		await super._evaluate(options);

		this._applyPostRollMutations();
		this._applyAnyDieCrits();

		if (this.modifierMode) {
			// ── Count crits BEFORE vicious explosions to avoid counting chain dice ──
			this.critCount = this._countModifierModeCrits();

			// ── Modifier-mode: per-die vicious explosion ──
			for (const term of this.terms) {
				if (!(term instanceof Terms.Die)) continue;
				const meta = getNimbleMods(term);
				if (meta?.canCrit && meta.explosionStyle === 'vicious') {
					await this._evaluateViciousExplosions(term);
				} else if (meta?.canCrit && meta.explosionStyle === 'standard') {
					await this._rollCritDice(term);
				}
			}
			this._finalizeOutcomeModifierMode();
			await this.settleCritDice();
		} else {
			// ── Legacy path ──
			const primaryTerm = this.terms.find((t) => t instanceof PrimaryDie);
			const rolledFace = primaryTerm?.options.rolledFace;
			if (typeof rolledFace === 'number') this.options.primaryDieBaseResult = rolledFace;
			if (primaryTerm && this._isMinionPool) {
				this._finalizeMinionPool();
			} else if (primaryTerm) {
				if (this.options.canCrit && this.options.explosionStyle === 'vicious') {
					await this._evaluateViciousExplosion(primaryTerm);
				} else if (this.options.canCrit && this.options.explosionStyle === 'standard') {
					await this._rollCritDice(primaryTerm);
				}
				this._finalizeOutcome(primaryTerm);
				await this.settleCritDice();
			}
		}

		if (this.options.forceMiss) {
			this.isMiss = true;
			this.isCritical = false;
			this.critCount = 0;
		}

		return this as DamageRoll.Evaluated<this>;
	}

	private _finalizeMaxDamage(): void {
		const forcedMiss = this.options.forceMiss === true;
		this.isMiss = forcedMiss;
		this.isCritical = !forcedMiss && this.options.maxDamage === 'crit';
		this.critCount = this.isCritical ? 1 : 0;
	}

	/**
	 * Interpret primary die outcome after evaluation and adjust total for
	 * vicious recalculation and primaryDieAsDamage exclusion.
	 */
	private _finalizeOutcome(primaryTerm: PrimaryDie): void {
		const isVicious = this.options.explosionStyle === 'vicious';

		// Crit = the kept face is at or above the crit face. Value-based (not
		// flag-based) so that explosionStyle: 'none', which never sets the
		// exploded flag, still detects crit correctly.
		if (this.options.canCrit) {
			this.isCritical = primaryTerm.results.some(
				(r) => r.active && !r.discarded && r.result >= primaryTerm.critFace,
			);
		}
		this.critCount = this.isCritical ? 1 : 0;

		if (this.options.canMiss) this.isMiss = primaryTerm.isMiss;

		this._applyBrutalRemapping(
			this.terms.filter((t): t is foundry.dice.terms.Die => t instanceof Terms.Die),
		);

		// Recalculate total if vicious explosion added dice
		// This must happen BEFORE primaryDieAsDamage exclusion to avoid double-counting
		if (isVicious && this.isCritical) {
			this._recalculateTotal();
		}

		// When primaryDieAsDamage is false, exclude the base die value from damage
		// (explosions still count toward damage)
		if (!this.options.primaryDieAsDamage) {
			// Find the base roll. The base die is always at index 0 of
			// `results` (pushed before any vicious explosion dice — see
			// `_evaluateViciousExplosion`, which appends with `.push()`), and
			// for non-vicious crits Foundry's native `x` modifier likewise
			// keeps the original die at index 0. We therefore take the FIRST
			// active, non-discarded result rather than filtering on the
			// `exploded` flag — the base die itself is marked `exploded` by
			// the vicious path, so a flag-based filter would skip it.
			const baseResult = primaryTerm.results.find((r) => r.active && !r.discarded);
			if (baseResult) {
				this.excludedPrimaryDieValue = baseResult.result;
				// Adjust the total by subtracting the base die value
				const internals = this as object as { _total: number };
				internals._total = (this._total ?? 0) - this.excludedPrimaryDieValue;
			}
		}
	}

	/**
	 * Extension point for features that mutate primary die values after
	 * rolling but before outcome resolution (e.g. Hexbinder Doomed,
	 * Vicious Opportunist). Intentionally empty today.
	 */
	private _applyPostRollMutations(): void {
		// No-op. Reserved for future mutation features.
	}

	/**
	 * A kept die that crits below its max rolls the die again, as a crit at the
	 * max does through Foundry's `x`. The dice it rolls go on only on the max.
	 */
	private async _rollCritDice(dieTerm: foundry.dice.terms.Die): Promise<void> {
		const faces = dieTerm.faces ?? 6;
		const pool = Number(dieTerm.number) || 1;
		const kept = dieTerm.results.find((r, index) => index < pool && r.active && !r.discarded);
		if (!kept || kept.exploded || kept.result >= faces) return;
		if (kept.result < this.critFaceOf(dieTerm)) return;

		const critRoll = new Roll(`1d${faces}x`);
		await critRoll.evaluate();
		const critTerm = critRoll.terms.find((t) => t instanceof Terms.Die) as
			| foundry.dice.terms.Die
			| undefined;
		if (!critTerm || critTerm.results.length === 0) return;

		kept.exploded = true;
		dieTerm.results.push(...critTerm.results);
		this.resetFormula();
		this._recalculateTotal();
	}

	/**
	 * Make this evaluated roll a crit that stays: a Forced Crit that always
	 * applies. The kept face stays and the crit dice are rolled. Returns the
	 * crit term and the dice it rolled, or null when the roll cannot crit, is a
	 * crit, or was made to miss.
	 */
	async makeCritical(): Promise<{ term: foundry.dice.terms.Die; drawn: number[] } | null> {
		if (this.noDice) return null;
		if (!this.options.canCrit || this.isCritical || this.options.forceMiss) return null;
		const term = this.modifierMode
			? this._modifierModeCritTerm()
			: this.terms.find((candidate) => candidate instanceof PrimaryDie);
		if (!term) return null;

		this.options.forcedCrit = 'always';
		// What gave a crit on a hit did not give this one.
		if (this.options.outcomeSources) delete this.options.outcomeSources.forcedCrit;
		if (term instanceof PrimaryDie) term.options.forcedCrit = 'always';
		const before = term.results.length;
		const style = this.modifierMode ? this.explosionStyleOf(term) : this.options.explosionStyle;
		if (style === 'vicious') {
			await (this.modifierMode
				? this._evaluateViciousExplosions(term)
				: this._evaluateViciousExplosion(term));
		} else if (style === 'standard') {
			await this._rollCritDice(term);
		}
		this.refreshOutcome();
		return { term, drawn: term.results.slice(before).map((r) => r.result) };
	}

	/**
	 * Roll the crit dice this roll calls for and has not rolled: the d20 crit
	 * die. A later change of the roll calls it again. Returns the dice it rolled.
	 */
	async settleCritDice(): Promise<number[]> {
		const anyDie = await this._settleAnyDieCritDice();
		return [...anyDie, ...(await settleCritDice(this, () => this._recalculateTotal()))];
	}

	/** With Feature Effects off: a row adds the crit dice of a rule, for later changes too. */
	async addCritDiceTo(spec: CritDiceSpec): Promise<{ term: PrimaryDie; drawn: number[] } | null> {
		return addCritDiceTo(this, spec);
	}

	/** Roll the dice of `spec` as a line of their own. The dice it rolled. */
	async addCritDice(spec: CritDiceSpec): Promise<number[]> {
		return addCritDice(this, spec, () => this._recalculateTotal());
	}

	/** The rules whose crit dice are on this roll. */
	critDiceKeys(): string[] {
		return critDiceKeys(this);
	}

	/** One line per feature that added crit dice. */
	critDiceLines(): CritDiceLine[] {
		return critDiceLinesOf(this.terms);
	}

	/** Every die of this role goes to its max. The old faces, for `restoreRoleDice`. */
	setRoleDiceToMax(role: string): number[] {
		return setRoleDiceToMax(this, role, () => this._recalculateTotal());
	}

	/** The dice of this role get back the faces `setRoleDiceToMax` gave. */
	restoreRoleDice(role: string, faces: readonly number[]): void {
		restoreRoleDice(this, role, faces, () => this._recalculateTotal());
	}

	/** Take the crit dice of one rule off the roll: its use went elsewhere this turn. */
	dropCritDice(key: string): void {
		dropCritDice(this, key, () => this._recalculateTotal());
	}

	/** Reroll the first crit die as a d20, and what it starts. Null when there is none or it is one. */
	async replaceCritDieWithD20(): Promise<{
		term: foundry.dice.terms.Die;
		drawn: number[];
	} | null> {
		return replaceCritDieWithD20(
			this,
			() => this._modifierModeCritTerm(),
			() => this._recalculateTotal(),
		);
	}

	/**
	 * Make a standard crit Vicious after it is rolled: each crit die gets the
	 * Vicious die. Null when the roll is no crit, or is Vicious.
	 */
	async makeVicious(): Promise<{ term: PrimaryDie; drawn: number[] } | null> {
		return makeVicious(this, () => this._recalculateTotal());
	}

	/**
	 * The lowest kept face of `term` that is a crit: the Primary Die's crit face,
	 * or in modifier mode the one of the first crit-capable term. Other dice crit
	 * only on their max.
	 */
	critFaceOf(term: unknown): number {
		const faces = (term as { faces?: number } | null)?.faces ?? 6;
		if (term instanceof PrimaryDie) return term.critFace;
		if (!this.modifierMode || !this.options.canCrit) return faces;
		return term === this._modifierModeCritTerm() ? critFaceOf(faces, this.options) : faces;
	}

	/** The first crit-capable die, also on a roll rebuilt from stored data. */
	private _modifierModeCritTerm(): foundry.dice.terms.Die | undefined {
		return this.terms.find(
			(candidate): candidate is foundry.dice.terms.Die =>
				candidate instanceof Terms.Die &&
				(getNimbleMods(candidate) ?? nimbleModsFromModifiers(candidate.modifiers))?.canCrit ===
					true,
		);
	}

	/**
	 * Manually resolves vicious crit explosion to avoid Dice So Nice preempting
	 * the rolls.
	 *
	 * Vicious explosion rules:
	 * 1. If initial die = max, roll 2 explosion dice
	 * 2. Left die can chain explode, right die cannot
	 * 3. If left die = max, roll 2 more dice
	 * 4. Continue until left die is NOT max
	 *
	 * @param dieTerm - The die term to evaluate for explosion
	 */
	private async _evaluateViciousExplosion(dieTerm: foundry.dice.terms.Die): Promise<void> {
		const faces = dieTerm.faces ?? 6;
		const maxIterations = 100; // Safety guard - even 100 consecutive max rolls is astronomically unlikely
		let iterations = 0;

		// Find the initial result (the base roll)
		const initialResult = dieTerm.results.find((r) => r.active && !r.discarded);
		if (!initialResult) return;

		if (initialResult.result < this.critFaceOf(dieTerm)) return;

		// Mark initial result as exploded
		initialResult.exploded = true;

		// Roll vicious explosion dice
		let lastLeftResult = faces;

		while (lastLeftResult === faces && iterations < maxIterations) {
			iterations++;

			// Roll 2 dice together as a single roll event for Dice So Nice
			const explosionRoll = new Roll(`2d${faces}`);
			await explosionRoll.evaluate();

			// Extract results from the evaluated roll
			const explosionDieTerm = explosionRoll.terms.find((t) => t instanceof Terms.Die) as
				| foundry.dice.terms.Die
				| undefined;
			if (!explosionDieTerm || explosionDieTerm.results.length < 2) break;

			const leftDie = explosionDieTerm.results[0] as foundry.dice.terms.DiceTerm.Result & {
				provenance?: string;
			};
			const rightDie = explosionDieTerm.results[1] as foundry.dice.terms.DiceTerm.Result & {
				provenance?: string;
			};

			// Tag provenance: left continues the explosion chain, right is the
			// extra die added by the vicious property. Visualizers (testbench,
			// chat card) can group / label each role.
			leftDie.provenance = 'viciousChain';
			rightDie.provenance = 'viciousBonus';

			// Add both to die term results
			dieTerm.results.push(leftDie);
			dieTerm.results.push(rightDie);

			// Left die determines if we continue
			lastLeftResult = leftDie.result;

			// If left die also hit max, mark it as exploded and continue
			if (lastLeftResult === faces) {
				leftDie.exploded = true;
			}
		}

		// Update the formula to reflect the explosion
		this.resetFormula();
	}

	/**
	 * Per-die vicious explosion for modifier-mode. Unlike `_evaluateViciousExplosion`
	 * which handles a single initial result, this method iterates ALL active,
	 * non-discarded results that rolled max in a multi-die term (e.g. 4d4cv where
	 * 2 of 4 dice crit) and fires a vicious explosion chain for each.
	 */
	private async _evaluateViciousExplosions(dieTerm: foundry.dice.terms.Die): Promise<void> {
		const faces = dieTerm.faces ?? 6;
		// Snapshot base results to avoid iterating over explosion dice we add
		const baseResults = [...dieTerm.results];

		for (const result of baseResults) {
			if (
				!result.active ||
				result.discarded ||
				result.exploded ||
				result.result < this._critFaceIn(dieTerm, result)
			) {
				continue;
			}

			// Mark as exploded and chain
			result.exploded = true;
			let lastLeftResult = faces;
			let iterations = 0;
			const maxIterations = 100;

			while (lastLeftResult === faces && iterations < maxIterations) {
				iterations++;
				const explosionRoll = new Roll(`2d${faces}`);
				await explosionRoll.evaluate();

				const explosionDieTerm = explosionRoll.terms.find((t) => t instanceof Terms.Die) as
					| foundry.dice.terms.Die
					| undefined;
				if (!explosionDieTerm || explosionDieTerm.results.length < 2) break;

				const leftDie = explosionDieTerm.results[0] as foundry.dice.terms.DiceTerm.Result & {
					provenance?: string;
				};
				const rightDie = explosionDieTerm.results[1] as foundry.dice.terms.DiceTerm.Result & {
					provenance?: string;
				};

				leftDie.provenance = 'viciousChain';
				rightDie.provenance = 'viciousBonus';
				dieTerm.results.push(leftDie);
				dieTerm.results.push(rightDie);

				lastLeftResult = leftDie.result;
				if (lastLeftResult === faces) leftDie.exploded = true;
			}
		}

		this.resetFormula();
	}

	/**
	 * When `brutalPrimary` is active, scan all Die terms and reassign
	 * `primaryDie` to the term containing the highest active non-discarded
	 * result. Ties: leftmost wins (strict `>`, not `>=`).
	 */
	private _applyBrutalRemapping(dieTerms: foundry.dice.terms.Die[]): void {
		if (!this.options.brutalPrimary) return;
		let highestValue = -1;
		let highestDie: foundry.dice.terms.Die | undefined;
		for (const term of dieTerms) {
			for (const r of term.results) {
				if (r.active && !r.discarded && r.result > highestValue) {
					highestValue = r.result;
					highestDie = term;
				}
			}
		}
		if (highestDie) this.primaryDie = highestDie;
	}

	/**
	 * The lowest crit face of `result` in modifier mode. Only the first kept die
	 * of the first crit-capable term reads the crit threshold and a Forced Crit.
	 */
	private _critFaceIn(
		term: foundry.dice.terms.Die,
		result: foundry.dice.terms.DiceTerm.Result,
	): number {
		const first = term.results.find((r) => r.active && !r.discarded);
		return result === first ? this.critFaceOf(term) : (term.faces ?? 6);
	}

	/** Count the crit-capable dice that rolled max, not their explosion dice. */
	private _countModifierModeCrits(): number {
		let count = 0;
		for (const term of this.terms) {
			if (!(term instanceof Terms.Die)) continue;
			const meta = getNimbleMods(term);
			if (!meta?.canCrit) continue;
			// Explosion dice come after the dice the term rolled.
			for (const r of term.results.slice(0, term.number ?? term.results.length)) {
				if (r.active && !r.discarded && r.result >= this._critFaceIn(term, r)) {
					count++;
				}
			}
		}
		return count;
	}

	/**
	 * Modifier-mode outcome finalization. Replaces `_finalizeOutcome` when the
	 * roll uses per-die modifiers instead of a PrimaryDie term.
	 */
	private _finalizeOutcomeModifierMode(): void {
		const dieTerms = this.terms.filter((t): t is foundry.dice.terms.Die => t instanceof Terms.Die);

		// ── Crit detection: critCount was computed before vicious explosions in _evaluate ──
		if (this.options.canCrit) {
			this.isCritical = this.critCount > 0;
		}

		// ── Miss detection: leftmost non-neutral Die ──
		if (this.options.canMiss) {
			const missDie = dieTerms.find((term) => {
				const meta = getNimbleMods(term);
				// A die is "neutral" if tagged `n` (canCrit:false, explosionStyle:'none')
				return !(meta && !meta.canCrit && meta.explosionStyle === 'none');
			});
			if (missDie) {
				const threshold = this.options.missThreshold ?? DEFAULT_MISS_THRESHOLD;
				const firstActive = missDie.results.find((r) => r.active && !r.discarded);
				this.isMiss =
					firstActive !== undefined &&
					firstActive.result <= threshold &&
					firstActive.result < this._critFaceIn(missDie, firstActive);
			} else {
				// All dice are neutral — no die qualifies for miss detection
				this.isMiss = false;
			}
		}

		// ── primaryDie assignment: leftmost c/cv tagged, or leftmost Die ──
		const taggedPrimary = dieTerms.find((term) => {
			const meta = getNimbleMods(term);
			return meta?.canCrit === true;
		});
		this.primaryDie = taggedPrimary ?? dieTerms[0];

		this._applyBrutalRemapping(dieTerms);

		// ── Recalculate total if any vicious die critted ──
		if (this.critCount > 0) {
			const hasVicious = dieTerms.some((term) => {
				const meta = getNimbleMods(term);
				return meta?.canCrit && meta.explosionStyle === 'vicious';
			});
			if (hasVicious) {
				this._recalculateTotal();
			}
		}

		// ── primaryDieAsDamage: false → exclude leftmost die's base value ──
		if (!this.options.primaryDieAsDamage) {
			const leftmostDie = dieTerms[0];
			if (leftmostDie) {
				const baseResult = leftmostDie.results.find((r) => r.active && !r.discarded);
				if (baseResult) {
					this.excludedPrimaryDieValue = baseResult.result;
					const internals = this as object as { _total: number };
					internals._total = (this._total ?? 0) - this.excludedPrimaryDieValue;
				}
			}
		}
	}

	/** How a die term of this roll explodes at its max. */
	explosionStyleOf(term: foundry.dice.terms.DiceTerm): ExplosionStyle {
		if (this.modifierMode) {
			const meta = getNimbleMods(term) ?? nimbleModsFromModifiers(term.modifiers);
			if (meta?.canCrit && meta.explosionStyle === 'vicious') return 'vicious';
		} else if (
			term instanceof PrimaryDie &&
			this.options.canCrit &&
			this.options.explosionStyle === 'vicious'
		) {
			return 'vicious';
		}
		return modifierExplosionStyle(term.modifiers);
	}

	/**
	 * "Add to Primary Die Result" of `term`, if it is the Primary Die and has
	 * one. `base` is the kept face before the bonus: the face itself while
	 * `primaryDieBonusOff` is set.
	 */
	primaryDieBonusOf(term: unknown): KeptDieBonus | null {
		const add = Number(this.options.primaryDieModifier) || 0;
		if (this._isPoolDie(term)) {
			const poolBase = term.options.rolledFace;
			return add && typeof poolBase === 'number' ? { add, base: poolBase } : null;
		}
		const base = this.options.primaryDieBaseResult;
		if (!add || typeof base !== 'number' || !this._isPresetPrimaryDie(term)) return null;
		return { add, base };
	}

	/**
	 * The Primary Die was rolled again; `keptBase` is its new face before the
	 * bonus. A set result no longer holds.
	 */
	primaryDieRerolled(term: unknown, keptBase: number | null): void {
		if (this._isPoolDie(term)) {
			if (keptBase !== null) this._setPoolDieBase(term, keptBase);
			return;
		}
		if (!this._isPresetPrimaryDie(term) || keptBase === null) return;
		if (this.options.primaryDieValue && this.options.primaryDieValue !== keptBase) {
			delete (this.options as Partial<DamageRoll.Options>).primaryDieValue;
		}
		this._setPrimaryDieBase(term, keptBase);
	}

	/**
	 * The kept Primary Die got a new face; `base` is that face before the bonus.
	 * A set value it no longer matches goes away. With `bonusOnFace` false, the
	 * new face holds no bonus.
	 */
	primaryDieChanged(term: unknown, base: number, bonusOnFace = true): void {
		if (this._isPoolDie(term)) {
			this._setPoolDieBase(term, base);
			return;
		}
		if (!this._isPresetPrimaryDie(term)) return;
		if (this.options.primaryDieValue && this.options.primaryDieValue !== base) {
			delete (this.options as Partial<DamageRoll.Options>).primaryDieValue;
		}
		this._setPrimaryDieBase(term, base, bonusOnFace);
	}

	/**
	 * Records the face before the bonus. A card from before the bonus stopped at
	 * the max has the damage past the max as a "+ N" term; it goes, and no new one comes.
	 */
	private _setPrimaryDieBase(
		term: PrimaryDie & { faces: number },
		base: number,
		bonusOnFace = true,
	): void {
		const add = Number(this.options.primaryDieModifier) || 0;
		const oldBase = this.options.primaryDieBaseResult;
		if (!add || typeof oldBase !== 'number') return;

		if (typeof term.options.rolledFace === 'number') term.options.rolledFace = base;
		else this._removePrimaryDieExcess(term, oldBase, add);
		this.options.primaryDieBaseResult = base;
		if (bonusOnFace) delete (this.options as Partial<DamageRoll.Options>).primaryDieBonusOff;
		else this.options.primaryDieBonusOff = true;
		this.resetFormula();
	}

	/** Take out the damage past the Primary Die's max on an old card. */
	private _removePrimaryDieExcess(term: PrimaryDie & { faces: number }, base: number, add: number) {
		const at = this.terms.indexOf(term) + 1;
		const oldExcess = base + add - term.faces;
		const [operator, excess] = this.terms.slice(at, at + 2);
		if (
			oldExcess > 0 &&
			operator instanceof Terms.OperatorTerm &&
			operator.operator === '+' &&
			excess instanceof Terms.NumericTerm &&
			excess.number === oldExcess
		) {
			this.terms.splice(at, 2);
		}
		return at;
	}

	private _isPresetPrimaryDie(term: unknown): term is PrimaryDie & { faces: number } {
		return (
			!this.modifierMode &&
			term instanceof PrimaryDie &&
			term === this.primaryDie &&
			typeof term.faces === 'number'
		);
	}

	/**
	 * Work out the total, crit and miss again after a die result of this
	 * evaluated roll changed.
	 */
	refreshOutcome(): void {
		if (!this.options.maxDamage) this._readAnyDieCritsAgain();
		const internals = this as unknown as {
			_total: number;
			_evaluateASTSync(node: unknown): number;
		};
		internals._total = internals._evaluateASTSync(CONFIG.Dice.parser.toAST(this.terms));
		this.excludedPrimaryDieValue = 0;
		if (this.options.maxDamage) {
			this._finalizeMaxDamage();
			return;
		}
		this.isCritical = this.options.canCrit ? undefined : false;
		this.isMiss = this.options.canMiss ? undefined : false;

		if (this.modifierMode) {
			for (const term of this.terms) {
				if (!(term instanceof Terms.Die) || getNimbleMods(term)) continue;
				const meta = nimbleModsFromModifiers(term.modifiers);
				if (meta) (term as unknown as Record<symbol, unknown>)[NIMBLE_MODS] = meta;
			}
			this.critCount = this._countModifierModeCrits();
			this._finalizeOutcomeModifierMode();
		} else if (this._isMinionPool) {
			this._finalizeMinionPool();
		} else {
			const primaryTerm = this.terms.find((t) => t instanceof PrimaryDie);
			if (primaryTerm) this._finalizeOutcome(primaryTerm);
		}

		if (this.options.forceMiss) {
			this.isMiss = true;
			this.isCritical = false;
			this.critCount = 0;
		}
	}

	/**
	 * Recalculates the roll total from all terms. Works in both legacy and
	 * modifier-mode by adding or taking away the active results of each
	 * Die/PrimaryDie term and the value of each other term, as the operator
	 * before it says. A formula with another operator is left to Foundry.
	 */
	private _recalculateTotal(): void {
		const internals = this as object as { _total: number; _evaluateTotal?(): number };
		let total = 0;
		let sign = 1;
		for (const term of this.terms) {
			if (term instanceof Terms.OperatorTerm) {
				if (term.operator !== '+' && term.operator !== '-') {
					if (typeof internals._evaluateTotal === 'function') {
						internals._total = internals._evaluateTotal();
					}
					return;
				}
				sign = term.operator === '-' ? -1 : 1;
				continue;
			}
			if (term instanceof Terms.Die) {
				total +=
					sign *
					term.results
						.filter((r) => r.active && !r.discarded)
						.reduce((sum, r) => sum + r.result, 0);
			} else if (term instanceof Terms.NumericTerm) {
				total += sign * term.number;
			} else if ('total' in term && typeof term.total === 'number') {
				total += sign * term.total;
			}
			sign = 1;
		}

		internals._total = total;
	}

	/**
	 * Serializes the roll to a JSON-compatible object for storage or transmission.
	 *
	 * Includes all DamageRoll-specific properties: originalFormula, isMiss, and isCritical.
	 * The roll data is a copy: it holds live actor data, and Foundry cleans what it stores in place.
	 *
	 * @returns The serialized roll data.
	 */
	override toJSON() {
		return {
			...super.toJSON(),
			data: foundry.utils.deepClone(this.data),
			originalFormula: this.originalFormula,
			isMiss: this.isMiss,
			isCritical: this.isCritical,
			critCount: this.critCount,
			excludedPrimaryDieValue: this.excludedPrimaryDieValue,
		};
	}

	/** ------------------------------------------------------ */
	/**                    Static Methods                      */
	/** ------------------------------------------------------ */

	/**
	 * Claim formulas containing Nimble die modifiers for DamageRoll processing.
	 * Called by Foundry's `Roll.create()` when iterating `CONFIG.Dice.rolls`.
	 *
	 * Alternation order matters: longer tokens first (`cv` before `c`,
	 * `khn`/`kln` before `n`). The trailing `(?![a-z])` prevents false
	 * positives against Foundry modifiers that share a prefix (e.g. `cs`
	 * count-successes, `cf` count-failures must not match Nimble `c`).
	 */
	static matches(formula: string): boolean {
		return /\d+d\d+(?:cv|c|v|khn|kln|n)(?![a-z])/.test(formula);
	}

	/**
	 * Type guard to check if terms array contains RollTerm instances.
	 *
	 * @param terms - The terms array to check.
	 * @returns True if all items in the array are RollTerm instances.
	 */
	private static _isRollTermArray(
		terms: DamageRoll.SerializedData['terms'],
	): terms is foundry.dice.terms.RollTerm[] {
		return Array.isArray(terms) && terms.every((t) => t instanceof foundry.dice.terms.RollTerm);
	}

	/**
	 * Sets the internal evaluated state of a roll.
	 *
	 * @param roll - The DamageRoll to mark as evaluated.
	 * @param total - The total value to set.
	 */
	/** Set while a roll is rebuilt, so its constructor does not roll a Primary Die that is replaced. */
	private static rebuilding = false;

	private static _rebuild(
		formula: string,
		data: DamageRoll.Data,
		options: DamageRoll.Options | undefined,
	): DamageRoll {
		DamageRoll.rebuilding = true;
		try {
			return new DamageRoll(formula, data, options);
		} finally {
			DamageRoll.rebuilding = false;
		}
	}

	private static _setEvaluatedState(roll: DamageRoll, total: number): void {
		const internals = roll as object as { _evaluated: boolean; _total: number };
		internals._evaluated = true;
		internals._total = total;
	}

	/**
	 * Creates a base Roll from serialized data for reconstruction.
	 *
	 * @param data - The serialized roll data.
	 * @returns A base Roll instance with reconstructed terms.
	 */
	private static _baseRollFromSerializedData(data: DamageRoll.SerializedData): Roll<AnyObject> {
		// Temporarily remove the class property to avoid infinite recursion
		// when calling the parent's fromData method
		const dataWithoutClass = { ...data };
		delete dataWithoutClass.class;

		// Foundry's Roll.fromData is typed as `Roll.Data`, but at runtime it accepts the broader
		// serialized shapes we store (including reconstructed term instances).
		return foundry.dice.Roll.fromData(dataWithoutClass as object as foundry.dice.Roll.Data);
	}

	/**
	 * Converts a standard Foundry Roll into a DamageRoll instance.
	 *
	 * @param roll - The Roll instance to convert.
	 * @returns A new DamageRoll with the same formula, data, options, and evaluated state.
	 */
	static fromRoll(roll) {
		const newRoll = DamageRoll._rebuild(roll.formula, roll.data, roll.options);
		Object.assign(newRoll, roll);
		return newRoll;
	}

	/**
	 * Reconstructs a DamageRoll from serialized data.
	 *
	 * This method properly restores all DamageRoll-specific state including:
	 * - The primary die term
	 * - Critical and miss status
	 * - Original formula
	 * - Evaluated state
	 *
	 * @template T - The Roll constructor type.
	 * @param data - The serialized roll data from `toJSON()`.
	 * @returns A fully reconstructed DamageRoll instance.
	 */
	static override fromData<T extends foundry.dice.Roll.AnyConstructor>(
		this: T,
		data: DamageRoll.SerializedData,
	): FixedInstanceType<T> {
		const baseRoll = DamageRoll._baseRollFromSerializedData(data);

		// Create a new DamageRoll instance
		// Use originalFormula if available, otherwise fall back to formula
		const formula = data.originalFormula ?? data.formula ?? baseRoll.formula;
		const options = (data.options ?? baseRoll.options) as DamageRoll.Options;
		const damageData = data.data ?? {};

		const roll = DamageRoll._rebuild(formula, damageData, options);

		if (baseRoll.terms && baseRoll.terms.length > 0) {
			// Restore terms from baseRoll (which has properly reconstructed term instances)
			// or from data if baseRoll doesn't have terms
			// This overwrites what the constructor did, which is important because
			// the constructor runs preprocessing that modifies terms
			roll.terms = baseRoll.terms;
		} else if (DamageRoll._isRollTermArray(data.terms)) {
			roll.terms = data.terms;
		}

		// Restore evaluated state using public methods
		const baseRollTotal = baseRoll.total;
		if (data.evaluated || baseRollTotal !== undefined) {
			const damageTotal = data.total ?? data._total ?? baseRollTotal ?? 0;
			DamageRoll._setEvaluatedState(roll, damageTotal);
		}

		// Restore custom properties
		roll.originalFormula = data.originalFormula ?? formula;
		roll._formula = data._formula ?? DamageRoll.getFormula(roll.terms);

		if (data.evaluated ?? true) {
			const opts = data.options;
			const optCritical =
				typeof opts === 'object' && opts !== null && typeof opts.isCritical === 'boolean'
					? opts.isCritical
					: undefined;
			const optMiss =
				typeof opts === 'object' && opts !== null && typeof opts.isMiss === 'boolean'
					? opts.isMiss
					: undefined;
			roll.isCritical = data.isCritical ?? optCritical;
			roll.isMiss = data.isMiss ?? optMiss;
		}

		if (roll.terms) {
			if (roll.modifierMode) {
				// Modifier-mode: primary is leftmost Die with c/cv modifier
				const taggedPrimary = roll.terms.find(
					(t) =>
						t instanceof Terms.Die &&
						Array.isArray(t.modifiers) &&
						(t.modifiers.includes('c') || t.modifiers.includes('cv')),
				);
				roll.primaryDie =
					(taggedPrimary as foundry.dice.terms.Die | undefined) ??
					(roll.terms.find((t) => t instanceof Terms.Die) as foundry.dice.terms.Die | undefined);
			} else {
				// Legacy: restore PrimaryDie if it exists in terms
				const primaryTerm = roll.terms.find((t) => t instanceof PrimaryDie);
				if (primaryTerm) {
					roll.primaryDie = primaryTerm;
				}
			}

			roll._applyBrutalRemapping(
				roll.terms.filter((t): t is foundry.dice.terms.Die => t instanceof Terms.Die),
			);
		}

		// Restore critCount and excludedPrimaryDieValue if serialized
		roll.critCount = data.critCount ?? 0;
		roll.excludedPrimaryDieValue = data.excludedPrimaryDieValue ?? 0;

		return roll as FixedInstanceType<T>;
	}
}

export { DamageRoll };
