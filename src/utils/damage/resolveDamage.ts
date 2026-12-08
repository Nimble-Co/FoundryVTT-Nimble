import type { DefendEffect } from '#types/defend.d.ts';
import type { DamageOutcomeNode } from '#types/effectTree.js';
import type { HeldChange } from '#types/heldChange.d.ts';
import { type ArmoredActor, actorArmorType } from '#utils/actor/actorArmorType.js';
import getDamageTypeLabel from '#utils/damage/getDamageTypeLabel.ts';
import { heldVulnerabilityTo } from '#utils/heldChange/heldChange.js';
import localize from '#utils/localize.ts';
import type { DamageRoll } from '../../dice/DamageRoll.js';
import {
	MONSTER_ARMOR_TYPES,
	type MonsterArmorType,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import type { DamageReductionEntry } from '../../models/rules/damageReduction.js';
import {
	getBankedDamageReduction,
	getBankedDamageReductionEntries,
} from './bankedDamageReduction.js';

export type DamageApplyOutcome = DamageOutcomeNode['outcome'] | 'noDamage';

export type DamageApplyOptions = {
	damageType?: string;
	damageMultiplier?: number;
	ignoreArmor?: boolean;
	/** How many steps lower the target's armor counts: Heavy to Medium to none. */
	lowerArmorSteps?: number;
	/** Flat damage that armor treats as a damage modifier, not as dice. */
	modifierOnly?: boolean;
	outcome?: DamageApplyOutcome;
	roll?: DamageRoll.SerializedData | null;
	rolls?: Array<DamageRoll.SerializedData | null | undefined>;
	isCritical?: boolean;
	/** The attack the damage comes from is a crit. Absent: read `isCritical`. */
	attackIsCritical?: boolean;
	/** The token that alone takes this damage. Absent: every target takes it. */
	forTarget?: string;
};

/**
 * Why a damage component resolved to less (or more) than it rolled. `kind`
 * drives the badge shown on the target row; `label` is the full rule text the
 * badge carries as a tooltip.
 */
export type DamageModifierKind = 'immune' | 'vulnerable' | 'resistant' | 'reduction';

export interface DamageModifier {
	kind: DamageModifierKind;
	label: string;
}

/** One damage component of a card, resolved against a single target. */
export interface TargetDamageComponent {
	damageType?: string;
	/** Localized damage type name, or null for untyped damage */
	typeLabel: string | null;
	/**
	 * What this component would deal before the target's defenses — the rolled
	 * total already scaled by the card's outcome, so a half-damage outcome is
	 * halved here. Not the raw roll.
	 */
	damageBeforeDefenses: number;
	adjustedDamage: number;
	modifiers: DamageModifier[];
}

export interface TargetDamageBreakdown {
	components: TargetDamageComponent[];
	total: number;
}

/** A Defend's effect on one token's damage: its armor, or the full effect. */
export type DefendDamage = number | Partial<DefendEffect>;

/**
 * The target's armor, counted `options.lowerArmorSteps` steps lower. Only monster armor reduces
 * incoming damage: a monster's own, or the creature's that a Form gives a hero. A hero's own armor
 * feeds the Defend reaction ("Armor represents your hero's ability to dodge or block damage when you
 * use the Defend reaction"), so it never reduces damage on its own and counts as 'none' here.
 */
function getEffectiveArmorType(
	actor: Actor.Implementation,
	options?: DamageApplyOptions,
): MonsterArmorType {
	const armor = actorArmorType(actor as unknown as ArmoredActor) ?? 'none';
	const steps = Math.max(0, Math.trunc(Number(options?.lowerArmorSteps) || 0));
	return MONSTER_ARMOR_TYPES[Math.max(0, MONSTER_ARMOR_TYPES.indexOf(armor) - steps)];
}

function getDamageRollTotal(serializedRoll: DamageRoll.SerializedData): number {
	const total = Number(serializedRoll.total ?? 0);
	if (!Number.isFinite(total) || total <= 0) return 0;
	return Math.floor(total);
}

function getSerializedDamageRolls(
	options: DamageApplyOptions | undefined,
): DamageRoll.SerializedData[] {
	const serializedRolls =
		options?.rolls?.filter((roll): roll is DamageRoll.SerializedData => roll != null) ?? [];
	if (options?.roll) serializedRolls.push(options.roll);
	return serializedRolls;
}

/**
 * Read a roll term's flavor from either the live term (`term.flavor` getter) or
 * its serialized shape (`term.options.flavor`). Flavored numeric terms in a
 * damage roll are banked dice-pool contributions (e.g. Berserker Fury Dice, or
 * manually-spent pool faces). Pack-authored formulas never flavor a flat
 * constant; static/situational modifiers are always added unflavored.
 */
function getTermFlavor(term: unknown): string {
	const serializedTerm = term as { flavor?: unknown; options?: { flavor?: unknown } };
	if (typeof serializedTerm.flavor === 'string' && serializedTerm.flavor.trim().length > 0) {
		return serializedTerm.flavor;
	}
	const optionsFlavor = serializedTerm.options?.flavor;
	return typeof optionsFlavor === 'string' ? optionsFlavor : '';
}

function getDiceDamageTotal(serializedRoll: DamageRoll.SerializedData): number | null {
	let diceDamage = 0;
	let hasDiceTerm = false;
	// A die times a number counts as that many times the die.
	let lastDieValue: number | null = null;
	let multipliesLastDie = false;

	if (!Array.isArray(serializedRoll.terms)) return null;

	for (const term of serializedRoll.terms) {
		const serializedTerm = term as {
			faces?: unknown;
			results?: unknown;
			number?: unknown;
			operator?: unknown;
		};
		const faces = Number(serializedTerm.faces);

		if (serializedTerm.operator !== undefined) {
			multipliesLastDie = serializedTerm.operator === '*' && lastDieValue !== null;
			if (!multipliesLastDie) lastDieValue = null;
			continue;
		}

		if (multipliesLastDie && (!Number.isFinite(faces) || faces <= 0)) {
			const factor = Number(serializedTerm.number);
			if (Number.isFinite(factor)) diceDamage += (lastDieValue ?? 0) * (factor - 1);
			multipliesLastDie = false;
			lastDieValue = null;
			continue;
		}
		multipliesLastDie = false;
		lastDieValue = null;

		if (!Number.isFinite(faces) || faces <= 0) {
			// Banked dice-pool faces (Fury Dice etc.) ship as flavored numeric
			// terms. Per Nimble rules "your Fury Dice are dice when calculating
			// damage for monster armor", so they belong in the dice total, not
			// among the armor-ignored modifiers.
			if (getTermFlavor(term).length < 1) continue;
			const numericValue = Number(serializedTerm.number);
			if (!Number.isFinite(numericValue)) continue;
			hasDiceTerm = true;
			diceDamage += numericValue;
			continue;
		}

		hasDiceTerm = true;

		if (!Array.isArray(serializedTerm.results)) continue;
		let dieValue = 0;
		for (const result of serializedTerm.results) {
			const serializedResult = result as {
				result?: unknown;
				active?: unknown;
				discarded?: unknown;
			};
			if (serializedResult.active === false || serializedResult.discarded === true) continue;

			const resultValue = Number(serializedResult.result);
			if (!Number.isFinite(resultValue)) continue;
			dieValue += resultValue;
		}
		diceDamage += dieValue;
		lastDieValue = dieValue;
	}

	if (!hasDiceTerm) return null;

	const excludedPrimaryDieValue = Number(serializedRoll.excludedPrimaryDieValue ?? 0);
	if (Number.isFinite(excludedPrimaryDieValue) && excludedPrimaryDieValue > 0) {
		diceDamage -= excludedPrimaryDieValue;
	}

	return Math.max(0, Math.floor(diceDamage));
}

function getNegativeModifierTotal(serializedRoll: DamageRoll.SerializedData): number {
	if (!Array.isArray(serializedRoll.terms)) return 0;

	let negativeModifierTotal = 0;
	let pendingOperator: '+' | '-' = '+';

	for (const term of serializedRoll.terms) {
		const serializedTerm = term as { operator?: unknown; number?: unknown; faces?: unknown };

		if (serializedTerm.operator === '+' || serializedTerm.operator === '-') {
			pendingOperator = serializedTerm.operator;
			continue;
		}

		const faces = Number(serializedTerm.faces);
		if (Number.isFinite(faces) && faces > 0) {
			pendingOperator = '+';
			continue;
		}

		// Flavored numeric terms are dice-pool contributions counted as dice by
		// getDiceDamageTotal, not modifiers, so skip them here to avoid
		// double-counting.
		if (getTermFlavor(term).length > 0) {
			pendingOperator = '+';
			continue;
		}

		const numericValue = Number(serializedTerm.number);
		if (!Number.isFinite(numericValue)) {
			pendingOperator = '+';
			continue;
		}

		let signedModifier = numericValue;
		if (pendingOperator === '-') signedModifier = -signedModifier;
		if (signedModifier < 0) negativeModifierTotal += signedModifier;
		pendingOperator = '+';
	}

	return Math.floor(negativeModifierTotal);
}

function calculateArmorAdjustedDamage(params: {
	actor: Actor.Implementation;
	damage: number;
	options?: DamageApplyOptions;
}): number {
	const damageOptions = params.options;
	const armorType = getEffectiveArmorType(params.actor, damageOptions);

	// Vulnerability is defined in terms of armor rather than as a multiplier:
	// "that kind of damage ignores its armor; if unarmored, they take double the
	// damage instead" (Core Rules glossary), and the GM guide scopes the first
	// half to monsters — "damage type vulnerabilities ignore monster armor".
	// Heroes therefore always take the doubling branch: their Armor is a Defend
	// value, so there is no armor for the damage to ignore. The incoming value
	// has already been scaled by the outcome, so doubling it here keeps
	// half-damage outcomes halved before the vulnerability applies.
	const isVulnerable = actorIsVulnerableToDamage(params.actor, damageOptions?.damageType);

	if (armorType === 'none') return isVulnerable ? params.damage * 2 : params.damage;
	if (damageOptions?.ignoreArmor === true) return params.damage;
	if (isVulnerable) return params.damage;
	if (damageOptions?.modifierOnly === true) {
		return damageOptions.attackIsCritical === true ? params.damage : 0;
	}
	const serializedRolls = getSerializedDamageRolls(damageOptions);
	const applyOutcomeHalfDamage = damageOptions?.outcome === 'halfDamage';
	const applyHeavyArmor = armorType === 'heavy';
	const attackIsCritical = damageOptions?.attackIsCritical === true;

	if (serializedRolls.length < 1) {
		if (damageOptions?.isCritical === true || attackIsCritical) {
			if (applyOutcomeHalfDamage) return Math.ceil(params.damage * 0.5);
			return params.damage;
		}

		// Without roll metadata, the incoming value already includes outcome scaling.
		// In this fallback, only apply armor reduction.
		if (applyHeavyArmor) return Math.ceil(params.damage * 0.5);
		return params.damage;
	}

	// Armor reads the stored roll, which does not have the multiplier of the node.
	const damageMultiplier = damageOptions?.damageMultiplier ?? 1;
	let totalAdjustedDamage = 0;
	for (const serializedRoll of serializedRolls) {
		const rollTotal = getDamageRollTotal(serializedRoll);
		if (serializedRoll.isCritical === true || attackIsCritical) {
			const critDamage = rollTotal * damageMultiplier;
			totalAdjustedDamage += applyOutcomeHalfDamage ? Math.ceil(critDamage * 0.5) : critDamage;
			continue;
		}

		const diceDamage = (getDiceDamageTotal(serializedRoll) ?? rollTotal) * damageMultiplier;
		const negativeModifierTotal = getNegativeModifierTotal(serializedRoll) * damageMultiplier;
		let adjustedDamage = diceDamage;
		if (applyOutcomeHalfDamage) adjustedDamage = Math.ceil(adjustedDamage * 0.5);
		if (applyHeavyArmor) adjustedDamage = Math.ceil(adjustedDamage * 0.5);
		adjustedDamage += negativeModifierTotal;
		totalAdjustedDamage += adjustedDamage;
	}

	return Math.max(0, Math.floor(totalAdjustedDamage));
}

/**
 * Sum the target's damageReduction rule entries that match the incoming damage
 * type. Untyped entries (empty damageTypes) always apply; typed entries apply
 * only when the incoming damage type is known and included — an unknown type
 * (e.g. the minion group attack card, which carries no roll metadata) must not
 * match type-scoped reductions.
 */
/** Typed scopes only match a known, included damage type; empty = all. */
function matchesDamageType(damageTypes: unknown, damageType?: string): boolean {
	const types = Array.isArray(damageTypes) ? damageTypes : [];
	if (types.length === 0) return true;
	return Boolean(damageType && types.includes(damageType));
}

/** Whether a damageReduction rule entry applies to this damage: its type, and a crit when it asks for one. */
function reductionApplies(
	reduction: { damageTypes: unknown; onlyCrits?: boolean },
	options?: DamageApplyOptions,
): boolean {
	if (!matchesDamageType(reduction.damageTypes, options?.damageType)) return false;
	if (reduction.onlyCrits !== true) return true;
	return (options?.attackIsCritical ?? options?.isCritical) === true;
}

/**
 * Resistance check: `half`-mode damageReduction rule entries and the actor's
 * `attributes.damageResistances` both mean "take half as much damage" (Core
 * Rules glossary). Halving applies once — multiple matching sources do not
 * stack into quarters.
 */
function actorResistsDamage(actor: Actor.Implementation, options?: DamageApplyOptions): boolean {
	const damageType = options?.damageType;
	const resistances = foundry.utils.getProperty(actor, 'system.attributes.damageResistances');
	if (Array.isArray(resistances) && damageType && resistances.includes(damageType)) return true;

	const reductions = foundry.utils.getProperty(actor, 'system.damageReductions') as
		| DamageReductionEntry[]
		| undefined;
	if (!Array.isArray(reductions)) return false;
	return reductions.some(
		(reduction) => reduction?.mode === 'half' && reductionApplies(reduction, options),
	);
}

function actorIsImmuneToDamage(actor: Actor.Implementation, damageType?: string): boolean {
	const immunities = foundry.utils.getProperty(actor, 'system.attributes.damageImmunities');
	return Array.isArray(immunities) && Boolean(damageType && immunities.includes(damageType));
}

function actorIsVulnerableToDamage(actor: Actor.Implementation, damageType?: string): boolean {
	const vulnerabilities = foundry.utils.getProperty(
		actor,
		'system.attributes.damageVulnerabilities',
	);
	return (
		(Array.isArray(vulnerabilities) &&
			Boolean(damageType && vulnerabilities.includes(damageType))) ||
		heldVulnerabilityTo(actor, damageType) !== null
	);
}

function describeBankedReduction(banked: { source: string | null; value: number }): DamageModifier {
	return {
		kind: 'reduction',
		label: banked.source
			? localize('NIMBLE.damageModifiers.bankedSource', {
					source: banked.source,
					value: String(banked.value),
				})
			: localize('NIMBLE.damageModifiers.banked', { value: String(banked.value) }),
	};
}

/** Badge text for one flat `damageReduction` rule entry. */
function describeFlatReduction(reduction: DamageReductionEntry): DamageModifier {
	const value = Math.floor(Number(reduction?.value));
	return {
		kind: 'reduction',
		label: reduction.label
			? localize('NIMBLE.damageModifiers.flat', {
					label: reduction.label,
					value: String(value),
				})
			: localize('NIMBLE.damageModifiers.flatGeneric', { value: String(value) }),
	};
}

/**
 * Human-readable reasons one damage packet resolves to something other than the
 * rolled total, for the defenses that are scoped to its own damage type:
 * immunity, vulnerability and resistance (attribute or half-mode rule). Armor is
 * excluded — the target list already shows it as an icon. Flat reductions and
 * the banked one-shot reduction are per attack, so `resolveDamageForActor`
 * appends those to whichever packet actually spent them.
 */
function describeDefenseModifiers(
	actor: Actor.Implementation,
	options?: DamageApplyOptions,
): DamageModifier[] {
	const modifiers: DamageModifier[] = [];
	const damageType = options?.damageType;
	const typeLabel = damageType ? getDamageTypeLabel(damageType) : '';

	if (actorIsImmuneToDamage(actor, damageType)) {
		modifiers.push({
			kind: 'immune',
			label: localize('NIMBLE.damageModifiers.immune', { type: typeLabel }),
		});
	}

	if (actorIsVulnerableToDamage(actor, damageType)) {
		const unarmored = getEffectiveArmorType(actor, options) === 'none';

		// Against an armored target all vulnerability does is bypass the armor, so
		// a card that already ignores armor gets no badge — nothing was changed.
		if (unarmored || options?.ignoreArmor !== true) {
			modifiers.push({
				kind: 'vulnerable',
				label: unarmored
					? localize('NIMBLE.damageModifiers.vulnerableUnarmored', { type: typeLabel })
					: localize('NIMBLE.damageModifiers.vulnerable', { type: typeLabel }),
			});
		}
	}

	const resistances = foundry.utils.getProperty(actor, 'system.attributes.damageResistances');
	if (Array.isArray(resistances) && damageType && resistances.includes(damageType)) {
		modifiers.push({
			kind: 'resistant',
			label: localize('NIMBLE.damageModifiers.resistant', { type: typeLabel }),
		});
	}

	const reductions = foundry.utils.getProperty(actor, 'system.damageReductions') as
		| DamageReductionEntry[]
		| undefined;
	if (!Array.isArray(reductions)) return modifiers;

	for (const reduction of reductions) {
		if (reduction?.mode !== 'half') continue;
		if (!reductionApplies(reduction, options)) continue;

		modifiers.push({
			kind: 'resistant',
			label: reduction.label
				? localize('NIMBLE.damageModifiers.resistanceSource', { label: reduction.label })
				: localize('NIMBLE.damageModifiers.resistanceGeneric'),
		});
	}

	return modifiers;
}

/**
 * Everything that scales a single damage packet by its own type: outcome/armor
 * halving (where vulnerability bypasses armor or doubles an unarmored target),
 * then immunity (zero), then resistance halving. Immunity outranks
 * vulnerability, so a target listed under both takes nothing.
 *
 * These stay per packet because each is a property of a damage type: a target
 * resistant to fire but not radiant must take the radiant in full. Flat
 * reductions and the banked one-shot reduction are per *attack* and are applied
 * by `resolveDamageForActor` over the packets together. Temp HP absorption
 * happens later still, inside `actor.applyDamage`.
 *
 * Halving rounds up, matching the heavy-armor convention. The books give one
 * data point on halving-vs-subtraction ordering, and it agrees with halving
 * first: Fey Touched halves or doubles "before armor is applied"
 * (CoreRules-2 "Fey Touched").
 */
function calculateDefenseAdjustedDamage(params: {
	actor: Actor.Implementation;
	damage: number;
	options?: DamageApplyOptions;
}): number {
	const armorAdjustedDamage = calculateArmorAdjustedDamage(params);
	const damageType = params.options?.damageType;
	if (actorIsImmuneToDamage(params.actor, damageType)) return 0;

	return actorResistsDamage(params.actor, params.options)
		? Math.ceil(armorAdjustedDamage * 0.5)
		: armorAdjustedDamage;
}

/** One damage packet of a card. */
export type DamagePacket = { value: number; options: DamageApplyOptions };

/** The packets one target takes: those for every target, and those for it alone. */
export function packetsFor(packets: DamagePacket[], targetUuid: string): DamagePacket[] {
	return packets.filter(({ options }) => !options.forTarget || options.forTarget === targetUuid);
}

export interface ResolvedDamageForActor {
	total: number;
	components: TargetDamageComponent[];
	/** Whether the actor's banked one-shot reduction was spent by this attack */
	consumedBank: boolean;
	/** The one-use vulnerabilities this damage used. */
	usedVulnerabilities: HeldChange[];
}

/**
 * One flat reduction the target has, with a running balance. Each entry is
 * worth its value once for the whole attack, because the rules word every flat
 * reduction as reducing "an attack": Defend ("reduce damage from any single
 * attack by your Armor"), Deflect, and the Berserker's "That all you got?!" all
 * read that way. It still only spends against damage of a type it is scoped to,
 * so a fire ward never soaks a slashing packet.
 */
interface PendingFlatReduction {
	damageTypes: unknown;
	onlyCrits?: boolean;
	/** Armor: damage "ignoring armor" goes past it. */
	isArmor?: boolean;
	remaining: number;
	modifier: DamageModifier;
}

function collectAttackFlatReductions(actor: Actor.Implementation): PendingFlatReduction[] {
	const reductions = foundry.utils.getProperty(actor, 'system.damageReductions') as
		| DamageReductionEntry[]
		| undefined;
	if (!Array.isArray(reductions)) return [];

	const pending: PendingFlatReduction[] = [];

	for (const reduction of reductions) {
		if (reduction?.mode === 'half') continue;
		const value = Number(reduction?.value);
		if (!Number.isFinite(value) || value <= 0) continue;

		pending.push({
			damageTypes: reduction.damageTypes,
			...(reduction.onlyCrits === true ? { onlyCrits: true } : {}),
			remaining: Math.floor(value),
			modifier: describeFlatReduction(reduction),
		});
	}

	return pending;
}

/**
 * Spend whatever of the attack's remaining flat reductions apply to one
 * packet's damage type, in declaration order. Mutates the balances, so a
 * reduction bigger than this packet carries into the next one.
 */
function spendFlatReductions(
	pending: PendingFlatReduction[],
	damage: number,
	options: DamageApplyOptions,
): { remainingDamage: number; spent: DamageModifier[] } {
	let remainingDamage = damage;
	const spent: DamageModifier[] = [];

	for (const reduction of pending) {
		if (remainingDamage <= 0) break;
		if (reduction.remaining <= 0) continue;
		if (!reductionApplies(reduction, options)) continue;
		if (reduction.isArmor && options.ignoreArmor === true) continue;

		const used = Math.min(remainingDamage, reduction.remaining);
		reduction.remaining -= used;
		remainingDamage -= used;
		spent.push(reduction.modifier);
	}

	return { remainingDamage, spent };
}

/**
 * Resolve every damage packet of one attack against one target: what each
 * packet deals after that target's defenses, and what the attack removes in
 * total.
 *
 * Armor, immunity and resistance resolve per packet; flat reductions and the
 * banked one-shot reduction resolve once for the attack. The per-attack
 * subtraction walks the packets in order, so a reduction larger than the first
 * packet carries into the next rather than being wasted on it.
 */
export function resolveDamageForActor(
	actor: Actor.Implementation,
	packets: DamagePacket[],
	{
		availableBank = getBankedDamageReduction(actor),
		defend = 0,
		firstAttackHalve = false,
	}: { availableBank?: number; defend?: DefendDamage; firstAttackHalve?: boolean } = {},
): ResolvedDamageForActor {
	const { armor: defendArmor = 0, halve = false } =
		typeof defend === 'number' ? { armor: defend } : defend;
	const pendingReductions = collectAttackFlatReductions(actor);
	if (defendArmor > 0 && !halve) {
		pendingReductions.unshift({
			damageTypes: [],
			isArmor: true,
			remaining: Math.floor(defendArmor),
			modifier: {
				kind: 'reduction',
				label: localize('NIMBLE.chat.defend.armorModifier', { value: String(defendArmor) }),
			},
		});
	}
	const bankedEntries = getBankedDamageReductionEntries(actor);

	let remainingBank = availableBank;
	let consumedBank = false;
	const usedVulnerabilities = new Map<string, HeldChange>();

	const components: TargetDamageComponent[] = [];
	let total = 0;

	for (const { value, options } of packets) {
		const defended = calculateDefenseAdjustedDamage({ actor, damage: value, options });
		let beforeReduction = Number.isFinite(defended) ? Math.max(0, defended) : 0;
		if (halve) beforeReduction = Math.ceil(beforeReduction * 0.5);
		if (firstAttackHalve) beforeReduction = Math.ceil(beforeReduction * 0.5);
		const heldVulnerability = heldVulnerabilityTo(actor, options.damageType);
		if (heldVulnerability && beforeReduction > 0) {
			usedVulnerabilities.set(heldVulnerability.effectId, heldVulnerability);
		}

		const reduced = spendFlatReductions(pendingReductions, beforeReduction, options);
		let adjustedDamage = reduced.remainingDamage;

		// The bank reduces "the damage taken" from the attack, so like a flat
		// reduction it carries across the packets. It stays one-shot: spending
		// any of it clears the effect, and whatever it over-absorbs is forfeit.
		const bankUsed = Math.min(adjustedDamage, remainingBank);
		const consumesBank = bankUsed > 0;
		if (consumesBank) {
			adjustedDamage -= bankUsed;
			remainingBank -= bankUsed;
			consumedBank = true;
		}

		adjustedDamage = Math.floor(adjustedDamage);
		total += adjustedDamage;

		const modifiers = describeDefenseModifiers(actor, options);
		// Name a flat reduction on the packets it actually spent against, since
		// it was subtracted from the attack rather than from every packet.
		modifiers.push(...reduced.spent);
		if (halve)
			modifiers.push({ kind: 'reduction', label: localize('NIMBLE.chat.defend.halfModifier') });
		if (firstAttackHalve)
			modifiers.push({
				kind: 'reduction',
				label: localize('NIMBLE.chat.firstAttack.halfModifier'),
			});
		if (consumesBank) modifiers.push(...bankedEntries.map(describeBankedReduction));

		components.push({
			damageType: options.damageType,
			typeLabel: options.damageType ? getDamageTypeLabel(options.damageType) : null,
			damageBeforeDefenses: Math.max(0, Math.floor(value)),
			adjustedDamage,
			modifiers,
		});
	}

	return {
		total,
		components,
		consumedBank,
		usedVulnerabilities: [...usedVulnerabilities.values()],
	};
}
