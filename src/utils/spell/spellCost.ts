import { isMonsterActorType } from '#documents/actor/monsterActorTypes.js';
import type { FormulaOwner } from '#types/formulaReferences.d.ts';
import type {
	CastTierOptions,
	ClassSpellcastingDeclaration,
	ResolvedSpellCost,
	SpellCostActorLike,
	SpellLike,
	UpcastSelection,
} from '#types/spellCost.d.ts';
import { rulesOfType } from '#utils/actor/actorRules.js';
import { dealDamage } from '#utils/damage/damageTaken.js';
import {
	buildEffectiveChargePoolMap,
	findChargePoolByIdentifier,
	resolveFormulaToInteger,
} from '../chargePool/helpers.js';
import type { ChargePoolMap } from '../chargePool/types.js';
import localize from '../localize.js';
import { asChargePoolActor } from './asChargePoolActor.js';
import { grantSettingsOf } from './grantSettings.js';
import { withManaCostChange } from './spellManaCostChange.js';

function declaresSpellcasting(spellcasting: ClassSpellcastingDeclaration | undefined): boolean {
	if (!spellcasting) return false;
	const poolIdentifier = spellcasting.cost?.poolIdentifier?.trim() ?? '';
	return poolIdentifier.length > 0 || spellcasting.castAtHighestTier === true;
}

/** Whether the character holds mana at all, so a mana cost can be paid. */
function hasManaCapacity(actor: SpellCostActorLike): boolean {
	const mana = actor?.system?.resources?.mana;
	return Math.max(mana?.max ?? 0, mana?.baseMax ?? 0) > 0;
}

type DeclaringClass = {
	identifier: string;
	spellcasting: ClassSpellcastingDeclaration;
	item: ClassItemLike;
};

type ClassItemLike = NonNullable<NonNullable<SpellCostActorLike['items']>['contents']>[number];

/** The key `levels.classes` uses: the document getter, which falls back to the name slug. */
function classIdentifier(item: ClassItemLike): string {
	return item.identifier || (item.system as { identifier?: string } | undefined)?.identifier || '';
}

/**
 * The class whose spellcasting declaration governs this cast, or null for the
 * default rule that a tiered spell costs its tier in mana.
 *
 * The declaration belongs to a class, so a character with more than one class
 * must not pay one class's cost for another class's spell. Attribution runs in
 * two steps: the spell's own class restriction when it has one, then the
 * character's single class when they have only one.
 *
 * Known limitation: most authored spells carry no class restriction, so a
 * multiclass character casting an unattributable spell falls back to mana
 * rather than guessing which class to charge. Attributing a spell by the school
 * that granted it would resolve this and is not built.
 */
function getDeclaringClass(actor: SpellCostActorLike, spell: SpellLike): DeclaringClass | null {
	const classItems = (actor?.items?.contents ?? []).filter((item) => item.type === 'class');
	if (classItems.length < 1) return null;

	const restrictedTo = (spell?.system?.classes ?? []).filter((identifier) => identifier.length > 0);

	const candidates =
		restrictedTo.length > 0
			? classItems.filter((item) => restrictedTo.includes(classIdentifier(item)))
			: classItems;

	const declared = candidates
		.map((item) => ({
			item,
			identifier: classIdentifier(item),
			spellcasting: (item.system as { spellcasting?: ClassSpellcastingDeclaration } | undefined)
				?.spellcasting,
		}))
		.filter((entry): entry is DeclaringClass => declaresSpellcasting(entry.spellcasting));

	if (declared.length < 1) return null;

	// More than one declared cost cannot name which pool pays, so the cast falls
	// back to mana. Two pool classes and no mana would then pay nothing, an
	// unshipped combination.
	if (declared.length > 1) return null;

	// With no restriction to narrow by, a single class is unambiguous and more
	// than one is not. Mana is the safe default for the ambiguous case, but only
	// for a character who holds mana: one who holds none would pay nothing at
	// all, so the single declared cost is read as the only thing that could be
	// paying for the cast.
	if (restrictedTo.length < 1 && classItems.length > 1 && hasManaCapacity(actor)) return null;

	return declared[0];
}

/** A live `freeSpellCost` rule on the caster takes the cost off this pool. */
function poolCostIsFree(actor: SpellCostActorLike, poolIdentifier: string): boolean {
	return rulesOfType(actor, 'freeSpellCost').some((rule) => rule.makesFree(poolIdentifier));
}

type SpellCostOptions = { castTier?: number };

/**
 * Builds a cost resolver bound to one actor. The charge-pool map and each
 * evaluated amount formula are computed once and shared across every spell
 * the resolver is asked about, so labelling a whole spell list costs the same
 * as labelling one spell. Build a fresh resolver per render; it does not
 * observe later changes to the actor.
 */
export function createSpellCostResolver(
	actor: SpellCostActorLike,
): (spell: SpellLike, options?: SpellCostOptions) => ResolvedSpellCost {
	let pools: ChargePoolMap | null = null;
	const amountsByFormula = new Map<string, number>();

	return (spell, { castTier }: SpellCostOptions = {}) => {
		const tier = spell?.system?.tier ?? 0;
		// A monster has no mana, so its spells cost nothing.
		if (tier <= 0 || isMonsterActorType(actor?.type)) return { type: 'none' };

		const declaring = getDeclaringClass(actor, spell);
		const spellcasting = declaring?.spellcasting;
		const poolIdentifier = spellcasting?.cost?.poolIdentifier?.trim() ?? '';
		if (poolIdentifier.length === 0) {
			return {
				type: 'mana',
				amount: withManaCostChange(castTier ?? tier, -grantPaidTier(actor, spell)),
			};
		}

		const formula = spellcasting?.cost?.amount ?? '1';
		let amount = amountsByFormula.get(formula);
		if (amount === undefined) {
			amount = Math.max(
				0,
				resolveFormulaToInteger(asChargePoolActor(actor), formula, {
					item: declaring?.item as FormulaOwner['item'],
				}),
			);
			amountsByFormula.set(formula, amount);
		}
		pools ??= buildEffectiveChargePoolMap(asChargePoolActor(actor));
		const poolEntry = findChargePoolByIdentifier(pools, poolIdentifier);

		// Past the declared level bound the consequence is not applied: the rule
		// that replaces it is not automated, so the overdraw is still offered and
		// its cost is settled at the table. The bound counts levels in the
		// declaring class, so levels in another class do not move it.
		const overdraftMaxLevel = spellcasting?.cost?.overdraftMaxLevel ?? null;
		const classLevel = actor?.levels?.classes?.[declaring?.identifier ?? ''] ?? 0;
		const overdraftResolvedAtTable =
			typeof overdraftMaxLevel === 'number' && classLevel > overdraftMaxLevel;

		return {
			type: 'pool',
			poolIdentifier,
			poolLabel: poolEntry?.pool.label ?? poolIdentifier,
			amount: poolCostIsFree(actor, poolIdentifier) || grantPaidTier(actor, spell) > 0 ? 0 : amount,
			overdraftConsequence: spellcasting?.cost?.overdraftConsequence ?? '',
			overdraftResolvedAtTable,
		};
	};
}

/**
 * Resolves what a cast of the given spell costs the given actor: nothing for
 * cantrips, the cast tier in mana by default, or the flat pool cost the
 * actor's class declares (0 while a `freeSpellCost` rule matches). Cost
 * resolution is independent of the resource spending automation setting so the
 * cost stays visible when automation is off.
 */
export function resolveSpellCost(
	actor: SpellCostActorLike,
	spell: SpellLike,
	options: SpellCostOptions = {},
): ResolvedSpellCost {
	return createSpellCostResolver(actor)(spell, options);
}

/**
 * Resolves the tier a spell is cast at when it is pinned: by the grant of a
 * Granted Spell that always casts at one tier, else by a class that declares
 * its spells always resolve at the highest unlocked tier. Returns null when
 * nothing pins the tier, leaving the cast tier a player choice.
 */
export function resolvePinnedCastTier(actor: SpellCostActorLike, spell: SpellLike): number | null {
	const tier = spell?.system?.tier ?? 0;
	if (tier <= 0) return null;

	const grantTier = grantSettingsOf(actor, spell).castTier;
	if (grantTier !== null) return Math.max(tier, grantTier);

	if (!getDeclaringClass(actor, spell)?.spellcasting.castAtHighestTier) return null;

	const unlockedTier = actor?.system?.resources?.highestUnlockedSpellTier ?? 0;
	return Math.max(tier, unlockedTier);
}

/** The tier a cast resolves at before an upcast: the pinned tier when it lifts the spell, else its own. */
export function baseCastTier(actor: SpellCostActorLike, spell: SpellLike): number {
	return (
		resolveEffectiveCastTier(spell, resolvePinnedCastTier(actor, spell)) ?? spell?.system?.tier ?? 0
	);
}

/**
 * The highest tier a cast of this spell can reach, upcasts included: the tier
 * the caster has unlocked. A grant or a use that ignores the unlocked tier
 * lifts it to the tier the spell casts at, and no higher. Null for an actor
 * with no tier ladder, such as a monster.
 */
export function highestCastTier(
	actor: SpellCostActorLike,
	spell: SpellLike,
	{ ignoresUnlockedTier = false }: CastTierOptions = {},
): number | null {
	const unlockedTier = actor?.system?.resources?.highestUnlockedSpellTier;
	if (unlockedTier === null || unlockedTier === undefined) return null;
	if (!ignoresUnlockedTier && grantSettingsOf(actor, spell).unlockedTier !== 'ignore') {
		return unlockedTier;
	}
	return Math.max(unlockedTier, baseCastTier(actor, spell));
}

/**
 * Whether the tier a spell casts at sits above what the caster may cast.
 *
 * The tier control only exists for a spell that scales, so this is the bound
 * for every other cast: a spell that does not scale, a pinned tier, or a
 * macro. An actor with no tier ladder, such as a monster, casts at the spell's
 * own tier and is never bounded, matching computeUpcastBounds.
 */
export function exceedsUnlockedSpellTier(
	actor: SpellCostActorLike,
	spell: SpellLike,
	options: CastTierOptions = {},
): boolean {
	if ((spell?.system?.tier ?? 0) <= 0) return false;

	const highest = highestCastTier(actor, spell, options);
	if (highest === null) return false;

	return baseCastTier(actor, spell) > highest;
}

/**
 * The tier that a grant with no mana pays: the tier the cast resolves at before
 * an upcast, so only an upcast above it costs mana. 0 when the grant pays nothing.
 */
export function grantPaidTier(actor: SpellCostActorLike, spell: SpellLike): number {
	if (grantSettingsOf(actor, spell).mana !== 'none') return 0;
	return Math.max(0, baseCastTier(actor, spell));
}

/**
 * The change that the caster's rules make to the mana a cast costs. A grant
 * that pays the cast tier takes a rule that adds mana out of it.
 */
export function withGrantManaCostChange(
	actor: SpellCostActorLike,
	spell: SpellLike,
	ruled: number,
): number {
	return grantPaidTier(actor, spell) > 0 ? Math.min(ruled, 0) : ruled;
}

/** The mana a cast at the tier it casts at before an upcast costs, after a grant with no mana. */
export function castManaOf(actor: SpellCostActorLike, spell: SpellLike): number {
	return withManaCostChange(baseCastTier(actor, spell), -grantPaidTier(actor, spell));
}

/**
 * Builds the upcast selection a pinned cast tier implies, for the activation
 * paths that never open a dialog. Returns null when there is nothing to
 * synthesize: the spell does not scale, or the pinned tier adds no steps.
 *
 * A pinned tier at or below the spell's own tier is deliberately skipped. It
 * contributes no upcast steps, and for a spell whose tier sits above what the
 * caster has unlocked it would exceed the upcast tier bound, so the cast
 * resolves at its base tier instead of failing.
 */
export function synthesizePinnedUpcast(
	spell: SpellLike,
	pinnedCastTier: number | null,
): UpcastSelection | null {
	if (pinnedCastTier === null) return null;

	const baseTier = spell?.system?.tier ?? 0;
	if (baseTier <= 0) return null;
	if (pinnedCastTier <= baseTier) return null;

	const scalingMode = spell?.system?.scaling?.mode ?? 'none';
	if (scalingMode === 'none') return null;

	return {
		manaToSpend: pinnedCastTier,
		choiceIndex: scalingMode === 'upcastChoice' ? 0 : undefined,
	};
}

/**
 * The tier a pinned cast actually resolves at, for labelling. A pinned tier
 * only lifts a spell that scales to it; a spell that does not scale casts
 * and is charged at its own tier, so null is returned for it.
 */
export function resolveEffectiveCastTier(
	spell: SpellLike,
	pinnedCastTier: number | null,
): number | null {
	return synthesizePinnedUpcast(spell, pinnedCastTier) ? pinnedCastTier : null;
}

/**
 * Renders a resolved cost as the short label the sheet and the cast dialog
 * both show. Returns null for a free cast so callers can omit the indicator.
 */
export function formatSpellCostLabel(cost: ResolvedSpellCost): string | null {
	if (cost.type === 'none') return null;
	if (cost.type === 'pool') {
		return localize('NIMBLE.ui.heroicActions.poolCost', {
			cost: String(cost.amount),
			pool: cost.poolLabel,
		});
	}
	if (cost.amount <= 0) return null;
	return localize('NIMBLE.ui.heroicActions.mana', { cost: String(cost.amount) });
}

/**
 * Computes the damage the declared overdraft consequence would deal, without
 * applying it. Used to tell the player what confirming will cost.
 */
export function previewOverdraftDamage(actor: SpellCostActorLike, cost: ResolvedSpellCost): number {
	if (cost.type !== 'pool' || cost.overdraftConsequence !== 'halfMaxHpDamage') return 0;
	if (cost.overdraftResolvedAtTable) return 0;
	return Math.floor((actor?.system?.attributes?.hp?.max ?? 0) / 2);
}

/**
 * Applies the declared overdraft consequence and returns the damage dealt.
 */
export async function applyOverdraftConsequence(
	actor: SpellCostActorLike,
	cost: ResolvedSpellCost,
): Promise<number> {
	const damage = previewOverdraftDamage(actor, cost);
	await dealDamage(actor, damage, { sourceUuid: (actor as { uuid?: string }).uuid ?? null });
	return damage;
}
