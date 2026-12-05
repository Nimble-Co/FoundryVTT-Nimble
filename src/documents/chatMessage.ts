import type { CardEvent } from '#types/cardEvent.d.ts';
import type { DefendEffect } from '#types/defend.d.ts';
export type SystemChatMessageTypes = Exclude<foundry.documents.BaseChatMessage.SubType, 'base'>;

import { createSubscriber } from 'svelte/reactivity';
import { SYSTEM_ID, systemHookName } from '#system';
import type { DamageOutcomeNode, EffectNode, HealingNode } from '#types/effectTree.js';
import type { AreaMaximizeFor, HeldChange } from '#types/heldChange.d.ts';
import type { MovementOffer, OfferCard } from '#types/movement.js';
import { type ArmoredActor, actorArmorType } from '#utils/actor/actorArmorType.js';
import { runningRule } from '#utils/actor/actorRules.js';
import { sideTokenOf } from '#utils/actor/isEnemyAttacker.js';
import { tempHpChoiceEvent } from '#utils/actor/tempHpChoice.js';
import { giveEnemyKillRecovery } from '#utils/chargePool/killRecovery.js';
import { givenByAnEffect } from '#utils/chat/applyEffectFromCard.js';
import { addCardEvents } from '#utils/chat/cardEvents.js';
import { cardTargetTokens } from '#utils/chat/cardTargetTokens.js';
import { inFlightSpendOffers, queueReactionWrite } from '#utils/chat/reactionWriteQueue.js';
import { collectInterposeOffers, spendLineCharges } from '#utils/combat/grantedActionOffers.js';
import { appendTypedBonusDamage } from '#utils/damage/appendTypedBonusDamage.js';
import {
	type AttackActivation,
	type AttackDelivery,
	deliveryOfCard,
	matchesAttackDelivery,
} from '#utils/damage/attackDelivery.js';
import {
	originIdentifierOfCard,
	originOfCard,
	originOwnerRules,
} from '#utils/damage/attackOrigin.js';
import {
	buildDeferredDamagePatch,
	findRollableDeferredDamageNode,
} from '#utils/damage/buildDeferredDamagePatch.js';
import { cardAttackers } from '#utils/damage/cardAttackers.js';
import {
	currentFirstAttackCombatId,
	decideFirstAttackHalve,
	HALVE_FIRST_ATTACK_PATH,
	readFirstAttackHalveStamp,
	rememberFirstAttackHalve,
} from '#utils/damage/firstAttackHalve.js';
import {
	findPrimaryDamageNode,
	foldBonusIntoPrimaryDamage,
} from '#utils/damage/foldBonusIntoPrimaryDamage.js';
import getDamageTypeLabel from '#utils/damage/getDamageTypeLabel.ts';
import { offerHalfDamageOnKill } from '#utils/damage/halfDamageOnKill.js';
import { damageAppliedTo, defendEffectsOf } from '#utils/defend/defendRecords.js';
import { type DicePoolConsumer, getDicePoolConsumers } from '#utils/dicePool/dicePoolConsumers.js';
import { setPoolFaces } from '#utils/dicePool/dicePoolRefill.js';
import { getPools as getDicePools } from '#utils/dicePool/dicePoolSync.js';
import { substituteSpendFormula } from '#utils/dicePool/substituteSpendFormula.js';
import { cardSchemaHas } from '#utils/documents/cardSchemaHas.js';
import { maximizedPackets } from '#utils/heldChange/areaMaximize.js';
import {
	heldMaximizeOnAreaTarget,
	heldVulnerabilityTo,
	isAttackRoll,
	spendHeldChanges,
} from '#utils/heldChange/heldChange.js';
import localize from '#utils/localize.ts';
import { reconcileMovementOffers, withEventOffers } from '#utils/movement/movementOffers.js';
import { SKIP_DICE_SO_NICE, showDiceAnimation } from '#utils/rolls/showDiceAnimation.js';
import { asksSave, requestSaves } from '#utils/saveRequest/saveRequests.js';
import isTokenDefeated from '#utils/tokens/isTokenDefeated.js';
import { hpForUndo } from '#utils/transformation/hpForUndo.js';
import { getRelevantNodes } from '#view/dataPreparationHelpers/effectTree/getRelevantNodes.ts';
import { DamageRoll } from '../dice/DamageRoll.js';
import {
	MONSTER_ARMOR_TYPES,
	type MonsterArmorType,
} from '../models/activeEffect/nimbleEffectChoices.js';
import type { DamageReductionEntry } from '../models/rules/damageReduction.js';
import { isRuleAutomationEnabled } from '../settings/automationSettings.js';
import { spendsPoolAgain } from '../utils/chargePool/attackPoolSpends.js';
import { rerollRecoveryChange } from '../utils/chargePool/chargePoolReroll.js';
import { giveMarkedDeathRecovery } from '../utils/chargePool/itemUseRecovery.js';
import { requestApplyCardDamage } from '../utils/chat/applyCardDamageRequest.js';
import { requestApplyUserDamage } from '../utils/chat/applyUserDamageRequest.js';
import { addedFormLooks, FORM_LOOKS_FLAG, formLooksOf } from '../utils/chat/cardLook.js';
import {
	type CardRequester,
	mayActFor,
	mayActHere,
	rejectCardRequest,
} from '../utils/chat/cardOperations.js';
import {
	clearBankedDamageReduction,
	getBankedDamageReduction,
	getBankedDamageReductionEntries,
} from '../utils/damage/bankedDamageReduction.js';
import { sendCritBack } from '../utils/damage/critBack.js';
import { withDamageCard } from '../utils/damage/damageCard.js';
import { damageTypesOf, dealDamage } from '../utils/damage/damageTaken.js';
import { applyHitConditions } from '../utils/damage/hitCondition.js';
import type { PoolSpendSelection } from '../utils/incomingReactions/incomingAttackReactions.js';
import {
	type IncomingReactionEntry,
	type RerollRecord,
	rerollTriggerMatches,
} from '../utils/incomingReactions/incomingReactionEntry.js';
import type { RerollingActor } from '../utils/reroll/rerollEntries.js';
import { noDamageTargetsOf, owesCritTriggers } from '../utils/rolls/cardRollState.js';
import { checkFormulaReferences } from '../utils/rolls/formulaReferences.js';
import { resultChangesOf } from '../utils/rolls/resultChanges.js';
import { flattenEffectsTree } from '../utils/treeManipulation/flattenEffectsTree.js';
import {
	CardChargeSpend,
	type ChargeSpendCard,
	type SpendForDamage,
} from './chatMessage/cardChargeSpend.js';
import {
	CardDamageBack,
	type DamageBackCard,
	type DamageBackRecord,
} from './chatMessage/cardDamageBack.js';
import { CardRerolls } from './chatMessage/cardRerolls.js';
import { CardRicochet, type CardRicochetFlags } from './chatMessage/cardRicochet.js';

/** Types for activation cards that have targets and effects */
type ActivationCardTypes = 'feature' | 'minionGroupAttack' | 'object' | 'reaction' | 'spell';

/** Record of applied healing for undo functionality */
export interface AppliedHealingRecord {
	effectId: string;
	healingType: string;
	amount: number;
	targets: Array<{
		uuid: string;
		tokenName: string;
		previousHp: number;
		previousTempHp: number;
		newHp: number;
		newTempHp: number;
	}>;
	appliedAt: number;
}

/** One target's damage, as it was removed. A token uuid has dots, so this is a list, not a map. */
export interface AppliedDamageTarget {
	uuid: string;
	tokenName: string;
	amount: number;
	previousHp: number;
	newHp: number;
	previousTempHp: number;
	newTempHp: number;
}

/** The damage an activation card removed, in target order, and the markers it set, so undo can clear them. */
export interface AppliedDamageRecord {
	targets: AppliedDamageTarget[];
	appliedAt: number;
	markedAppliedTo?: string[];
	markedDamageApplied?: boolean;
}

/** System data for activation cards */
interface ActivationCardSystemData {
	targets: string[];
	isCritical: boolean;
	isMiss: boolean;
	discardedCritTriggers?: boolean;
	discardedCritTriggersFired?: boolean;
	rerolls?: RerollRecord[];
	activation?: AttackActivation & {
		effects: unknown[];
		[key: string]: unknown;
	};
	/** The type of the item of a feature card. */
	featureType?: string;
	appliedHealing?: Record<string, AppliedHealingRecord>;
	appliedDamage?: AppliedDamageRecord;
	[key: string]: unknown;
}

type HpMutableActor = Actor.Implementation &
	Pick<NimbleBaseActorInterface, 'applyDamage' | 'applyHealing' | 'setCurrentHP' | 'setTempHP'>;

type DamageApplyOutcome = DamageOutcomeNode['outcome'] | 'noDamage';

/** The damage of an outcome that the creature that used the item takes, as its button shows it. */
export interface UserDamageState {
	/** After the user's defenses; null when the user has no token on the scene. */
	amount: number | null;
	/** What it dealt, once taken. */
	taken: number | null;
	userName: string;
	/** This client's user may click: the GM, or a player who owns the user. */
	mayTake: boolean;
	/** A roll of the card has a result to keep first. */
	waits: boolean;
}

type DamageApplyOptions = {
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

interface DamageApplicationTarget {
	actor: HpMutableActor;
	adjustedDamage: number;
	usedVulnerabilities: HeldChange[];
	/** The change that maximized an area roll against this target. */
	usedMaximize: HeldChange | null;
	/** The damage types that dealt more than 0 to this target. */
	damageTypes: string[];
	/** The token this damage was applied through. */
	tokenUuid: string;
	/** The outcome-scaled roll, before armor and other defenses. */
	rolledDamage: number;
}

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

export const LATCHED_DAMAGE_FLAG = 'latchedDamageApplied';

/** A Defend's effect on one token's damage: its armor, or the full effect. */
type DefendDamage = number | Partial<DefendEffect>;

/** A targeted token, in the card's target order, whether or not it takes damage. */
interface ConsideredDamageTarget {
	uuid: string;
	tokenName: string;
	actor: HpMutableActor;
	/** Null when this target takes none of the attack. */
	application: DamageApplicationTarget | null;
}

interface DamageApplicationPlan {
	hasTargets: boolean;
	applicableTargets: DamageApplicationTarget[];
	/** Every resolved target, in the order the card lists them. */
	considered: ConsideredDamageTarget[];
	zeroDamageTargetNames: string[];
	/** The creatures the card hits for 0 damage. A crit still hits them. */
	zeroDamageActors: HpMutableActor[];
	/** Targets whose banked one-shot reduction is consumed by this application */
	bankedReductionActors: HpMutableActor[];
}

/** The armor steps lower that a damage node asks for, as damage options. */
function lowerArmorStepsOf(node: object): { lowerArmorSteps?: number } {
	const steps = (node as { lowerArmorSteps?: number }).lowerArmorSteps;
	return steps ? { lowerArmorSteps: steps } : {};
}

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

/** One damage packet of a card, as `#collectApplicableDamageRolls` reports it. */
type DamagePacket = { value: number; options: DamageApplyOptions };

/** The packets one target takes: those for every target, and those for it alone. */
function packetsFor(packets: DamagePacket[], targetUuid: string): DamagePacket[] {
	return packets.filter(({ options }) => !options.forTarget || options.forTarget === targetUuid);
}

interface ResolvedDamageForActor {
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
function resolveDamageForActor(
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

/** An area attack rolls once; a target that holds a maximize change takes the highest total alone. */
function areaMaximizeOf(
	system: ActivationCardSystemData,
	attacker: Actor | null,
): AreaMaximizeFor | undefined {
	const { activation } = system;
	if (!activation?.acquireTargetsFromTemplate || !activation.template?.shape) return undefined;
	const delivery = deliveryOfCard(system, attacker);
	return (actor) => heldMaximizeOnAreaTarget(actor as never, attacker as never, delivery);
}

function hpOf(actor: Actor.Implementation): number {
	const value = Number(foundry.utils.getProperty(actor, 'system.attributes.hp.value') ?? 0);
	return Number.isFinite(value) ? value : 0;
}

function tempHpOf(actor: Actor.Implementation): number {
	const value = Number(foundry.utils.getProperty(actor, 'system.attributes.hp.temp') ?? 0);
	return Number.isFinite(value) ? value : 0;
}

function appliedDamageUpdate(
	records: AppliedDamageTarget[],
	marked: { appliedTo: string[]; damageApplied: boolean } = { appliedTo: [], damageApplied: false },
): Record<string, unknown> {
	return {
		'system.appliedDamage': {
			targets: records,
			appliedAt: Date.now(),
			markedAppliedTo: marked.appliedTo,
			markedDamageApplied: marked.damageApplied,
		},
	};
}

function actorOfToken(uuid: string): HpMutableActor | null {
	return ((fromUuidSync(uuid) as TokenDocument | null)?.actor as HpMutableActor | null) ?? null;
}

function tokenLabel(tokenDocument: TokenDocument | null, actor: { name?: string | null }): string {
	return tokenDocument?.name || actor.name || localize('NIMBLE.ui.heroicActions.unknown');
}

/** Amount 0, with HP unchanged: the attack reached the target and removed nothing. */
function unchangedDamageRecords(considered: ConsideredDamageTarget[]): AppliedDamageTarget[] {
	return considered.map((entry) => {
		const hp = hpOf(entry.actor);
		const tempHp = tempHpOf(entry.actor);
		return {
			uuid: entry.uuid,
			tokenName: entry.tokenName,
			amount: 0,
			previousHp: hp,
			newHp: hp,
			previousTempHp: tempHp,
			newTempHp: tempHp,
		};
	});
}

function buildDamageApplicationPlan(params: {
	targets: string[];
	packets: DamagePacket[];
	noDamageTargets?: ReadonlyMap<string, unknown>;
	defendEffects?: ReadonlyMap<string, DefendEffect>;
	/** An area card: the change on a target that maximizes the roll against it. */
	areaMaximizeFor?: AreaMaximizeFor;
	/** The first attack against this creature this round. Read-only: applying the damage records it. */
	firstAttackHalveFor?: (actor: HpMutableActor) => boolean;
}): DamageApplicationPlan {
	const applicableTargets: DamageApplicationTarget[] = [];
	const considered: ConsideredDamageTarget[] = [];
	const zeroDamageTargetNames = new Set<string>();
	const zeroDamageActors = new Set<HpMutableActor>();
	const bankedReductionActors = new Set<HpMutableActor>();

	for (const uuid of params.targets) {
		const tokenDocument = fromUuidSync(uuid) as TokenDocument | null;
		const actor = tokenDocument?.actor as HpMutableActor | null;
		if (!actor) continue;
		const tokenName = tokenLabel(tokenDocument, actor);

		// Before any reduction: this target's bank stays for an attack that hurts it.
		const defend = params.defendEffects?.get(uuid);
		if (params.noDamageTargets?.has(uuid) || defend?.zero) {
			zeroDamageActors.add(actor);
			zeroDamageTargetNames.add(tokenName);
			considered.push({ uuid, tokenName, actor, application: null });
			continue;
		}

		// A banked reduction is one-shot: when the same actor is targeted through
		// multiple tokens, only its first application entry gets the bank. It is
		// only consumed when the attack would otherwise deal damage — immunity or
		// armor zeroing it leaves the bank in place.
		const availableBank = bankedReductionActors.has(actor) ? 0 : getBankedDamageReduction(actor);
		const usedMaximize = params.areaMaximizeFor?.(actor) ?? null;
		const ownPackets = packetsFor(params.packets, uuid);
		const packets = usedMaximize ? maximizedPackets(ownPackets) : ownPackets;
		const resolved = resolveDamageForActor(actor, packets, {
			availableBank,
			defend,
			firstAttackHalve: params.firstAttackHalveFor?.(actor) === true,
		});
		if (resolved.consumedBank) bankedReductionActors.add(actor);

		if (!Number.isFinite(resolved.total) || resolved.total <= 0) {
			zeroDamageActors.add(actor);
			zeroDamageTargetNames.add(tokenName);
			considered.push({ uuid, tokenName, actor, application: null });
			continue;
		}

		const application: DamageApplicationTarget = {
			actor,
			tokenUuid: uuid,
			rolledDamage: resolved.components.reduce((sum, part) => sum + part.damageBeforeDefenses, 0),
			adjustedDamage: resolved.total,
			usedVulnerabilities: resolved.usedVulnerabilities,
			usedMaximize,
			damageTypes: damageTypesOf(resolved.components),
		};
		applicableTargets.push(application);
		considered.push({ uuid, tokenName, actor, application });
	}

	return {
		hasTargets: params.targets.length > 0,
		applicableTargets,
		considered,
		zeroDamageTargetNames: [...zeroDamageTargetNames],
		zeroDamageActors: [...zeroDamageActors],
		bankedReductionActors: [...bankedReductionActors],
	};
}

/**
 * Map a card picker's selection onto the pool as it stands now. Indices alone
 * are not enough: the pool can change between opening the picker and
 * confirming it (a refill trigger, another feature spending a die), so the
 * faces the player was shown must still sit at the indices they chose.
 * Returns null when the selection no longer describes the live pool.
 */
function resolvePoolSpendSelection(
	faces: number[],
	selection: PoolSpendSelection,
): { spentFaces: number[]; remainingFaces: number[] } | null {
	const pickedIndices = [...new Set(selection.faceIndices)];
	if (pickedIndices.length < 1) return null;
	if (pickedIndices.length !== selection.expectedFaces?.length) return null;

	const spentFaces: number[] = [];
	for (let position = 0; position < pickedIndices.length; position += 1) {
		const index = pickedIndices[position];
		if (!Number.isInteger(index) || index < 0 || index >= faces.length) return null;
		if (faces[index] !== selection.expectedFaces[position]) return null;
		spentFaces.push(faces[index]);
	}

	const picked = new Set(pickedIndices);
	return {
		spentFaces,
		remainingFaces: faces.filter((_, index) => !picked.has(index)),
	};
}

/** Whether an activation spreads one roll over a template's targets, so it cannot crit or miss. */
function isAreaActivation(activation: Record<string, unknown>): boolean {
	const shape = (activation.template as { shape?: string } | undefined)?.shape ?? '';
	return !!activation.acquireTargetsFromTemplate && shape !== '';
}

/** Whether the card's activation makes an attack roll, which can hit, crit or miss. */
function hasAttackRoll(activation: ActivationCardSystemData['activation']): boolean {
	if (!activation) return false;
	const targets = activation.targets as { attackType?: string } | undefined;
	const damage = flattenEffectsTree((activation.effects ?? []) as EffectNode[]).find(
		(node) => node.type === 'damage',
	) as { canCrit?: boolean; canMiss?: boolean } | undefined;
	return isAttackRoll(targets?.attackType, damage);
}

/** Whether a deferred roll became the card's primary damage roll. Never for an area activation. */
function isPrimaryDeferredRoll(activation: Record<string, unknown>, nodeId: string): boolean {
	if (isAreaActivation(activation)) return false;
	const nodes = flattenEffectsTree((activation.effects ?? []) as EffectNode[]);
	return findPrimaryDamageNode(nodes)?.id === nodeId;
}

/** The actor of a healing target: a token's actor, or the actor itself. */
function actorOfHealingTarget(document: TokenDocument | null): HpMutableActor | null {
	const holder = document as unknown as { actor?: unknown } | null;
	return ((holder?.actor ?? holder) as HpMutableActor | null) ?? null;
}

class NimbleChatMessage extends ChatMessage {
	declare type: SystemChatMessageTypes;

	#subscribe: ReturnType<typeof createSubscriber>;

	/** Damage Back on this card. */
	readonly cardDamageBack = new CardDamageBack({
		id: () => this.id,
		card: () => this,
		// Not `speakerActor`: it falls back to the author's character.
		attacker: () =>
			(this.constructor as typeof ChatMessage).getSpeakerActor(
				this.speaker,
			) as unknown as ReturnType<DamageBackCard['attacker']>,
		records: () => (this.system as { damageBack?: DamageBackRecord[] }).damageBack ?? [],
		update: (changes) => this.update(changes),
		attackers: () =>
			cardAttackers(
				this as never,
				(this.constructor as typeof ChatMessage).getSpeakerActor(this.speaker),
				this.#attackDelivery(),
			) as ReturnType<NonNullable<DamageBackCard['attackers']>>,
		delivery: () => this.#attackDelivery(),
		damageAfterDefenses: (actor, amount, { damageType, roll }) =>
			resolveDamageForActor(
				actor as unknown as Actor.Implementation,
				[{ value: amount, options: { damageType, ...(roll ? { roll: roll as never } : {}) } }],
				{ availableBank: 0 },
			).total,
	});

	/** The ricochet of a hit on this card. */
	readonly cardRicochet = new CardRicochet({
		id: () => this.id,
		card: () => this,
		isHit: () => this.isActivationCard() && this.system.isMiss !== true,
		attacker: () =>
			(this.constructor as typeof ChatMessage).getSpeakerActor(this.speaker) as {
				rules?: unknown;
				uuid?: string | null;
			} | null,
		flags: () => (this.flags as Record<string, CardRicochetFlags | undefined>)?.[SYSTEM_ID],
		damagePackets: () => this.#applicableDamagePackets(),
		damageAfterDefenses: (actor, packets) =>
			resolveDamageForActor(actor, packets as DamagePacket[]),
		endedLines: () => this.#endedLines(),
		setFlag: (key, value) => this.setFlag(SYSTEM_ID, key, value),
	});

	/** Rerolls, roll changes and kept results on this card. */
	readonly cardRerolls = new CardRerolls({
		id: () => this.id,
		type: () => this.type,
		system: () => this.system,
		rollsSource: () => ((this._source as { rolls?: string[] }).rolls ?? []) as string[],
		isActivationCard: () => this.isActivationCard(),
		// Not `speakerActor`: it falls back to the author's character.
		attacker: () =>
			(this.constructor as typeof ChatMessage).getSpeakerActor(
				this.speaker,
			) as unknown as RerollingActor | null,
		flags: () => (this.flags as Record<string, Record<string, unknown> | undefined>)?.[SYSTEM_ID],
		incomingReactions: () => this.#incomingReactionEntries(),
		validateIncomingReaction: (entryId, kind, requestingUserId, viaSocket) =>
			this.#validateIncomingReaction(entryId, kind, requestingUserId, viaSocket),
		attackDelivery: () => this.#attackDelivery(),
		movementOfferChanges: (changes) => this.#movementOfferChanges(changes),
		update: (changes) => this.update(changes),
	});

	/** Spends of charges from the buttons on this card. */
	readonly cardChargeSpend = new CardChargeSpend({
		card: () => this,
		isActivationCard: () => this.isActivationCard(),
		system: () => this.system as unknown as ReturnType<ChargeSpendCard['system']>,
		rollsSource: () => ((this._source as { rolls?: string[] }).rolls ?? []) as string[],
		flags: () => (this.flags as Record<string, Record<string, unknown> | undefined>)?.[SYSTEM_ID],
		attackDelivery: () => this.#attackDelivery(),
		sourceItem: () => this.#cardSourceItem(),
		spendsPoolAgain: (entry) => this.spendsPoolAgain(entry),
		queueSpendOffer: (entryId, apply) => this.#queueSpendOffer(entryId, apply),
		spendOfferEntry: (entryId, requestingUserId, viaSocket) =>
			this.#spendOfferEntry(entryId, requestingUserId, viaSocket),
		landSpendForDamage: (entry, reject, spend) => this.#landSpendForDamage(entry, reject, spend),
	});

	constructor(data: ChatMessage.CreateData, context?: ChatMessage.ConstructionContext) {
		super(data, context);

		this.#subscribe = createSubscriber((update) => {
			const updateActorHook = Hooks.on('updateActor', (triggeringDocument, _change, options) => {
				if ((options as { diff?: boolean }).diff === false) return;

				let requiresUpdate = false;

				if (this.isActivationCard()) {
					const actorWithTokens = triggeringDocument as {
						getDependentTokens?(): { uuid: string }[];
					};
					const dependentTokens = actorWithTokens.getDependentTokens?.() ?? [];
					const systemData = this.system as ActivationCardSystemData;

					for (const token of dependentTokens) {
						if (systemData.targets?.includes(token.uuid)) requiresUpdate = true;
					}
				}

				if (this.cardRerolls.waitsOnRerollActor((triggeringDocument as { uuid?: string }).uuid)) {
					requiresUpdate = true;
				}

				if (requiresUpdate) update();
			});

			// Charge pools can live on the actor's items.
			const updateItemHook = Hooks.on('updateItem', (triggeringDocument, _change, options) => {
				if ((options as { diff?: boolean }).diff === false) return;
				const parent = (triggeringDocument as { parent?: { uuid?: string } | null }).parent;
				if (this.cardRerolls.waitsOnRerollActor(parent?.uuid)) update();
			});

			const updateChatMessageHook = Hooks.on(
				'updateChatMessage',
				(triggeringDocument, _change, options) => {
					if ((options as { diff?: boolean }).diff === false) return;
					if (triggeringDocument._id === this.id) update();
				},
			);

			const updateUserHook = Hooks.on('updateUser', (triggeringDocument, _change, options) => {
				if ((options as { diff?: boolean }).diff === false) return;
				if (triggeringDocument._id === this.author?.id) update();
			});

			return () => {
				Hooks.off('updateActor', updateActorHook);
				Hooks.off('updateItem', updateItemHook);
				Hooks.off('updateChatMessage', updateChatMessageHook);
				Hooks.off('updateUser', updateUserHook);
			};
		});
	}

	/** ------------------------------------------------------ */
	/**                    Type Helpers                        */
	/** ------------------------------------------------------ */
	isType<TypeName extends SystemChatMessageTypes>(type: TypeName): boolean {
		return type === this.type;
	}

	isMinionGroupAttackCard(): boolean {
		return this.type === 'minionGroupAttack';
	}

	/** Check if this chat message is an activation card type (feature, object, or spell) */
	isActivationCard(): this is NimbleChatMessage & { system: ActivationCardSystemData } {
		return (
			(this.activationCardTypes as string[]).includes(this.type) || this.isMinionGroupAttackCard()
		);
	}

	/** ------------------------------------------------------ */
	/**                       Getters                          */
	/** ------------------------------------------------------ */
	get activationCardTypes(): ActivationCardTypes[] {
		return ['feature', 'minionGroupAttack', 'object', 'reaction', 'spell'];
	}

	get reactive() {
		this.#subscribe();

		return this;
	}

	get effectNodes(): EffectNode[][] {
		if (!this.isActivationCard()) return [];

		const contexts: string[] = [];
		const systemData = this.system as ActivationCardSystemData;

		if (systemData.isCritical) contexts.push('criticalHit', 'hit');
		else if (systemData.isMiss) contexts.push('miss');
		else contexts.push('hit');

		const effects = ((systemData.activation?.effects as EffectNode[] | undefined) ??
			[]) as EffectNode[];
		const nodes = getRelevantNodes(effects, contexts, {
			includeBaseDamageNodes: systemData.isMiss,
		});

		// Add a "MISS" text hint at the start if the attack missed and there isn't one already
		if (systemData.isMiss) {
			const hasMissHint = nodes.some((group) =>
				group.some(
					(node) =>
						node.type === 'note' && (node as { text?: string }).text?.toUpperCase() === 'MISS',
				),
			);

			if (!hasMissHint) {
				const missHintNode: EffectNode = {
					id: 'miss-hint',
					type: 'note',
					noteType: 'warning',
					text: 'MISS',
					parentContext: 'miss',
					parentNode: null,
				};
				// Insert as the first group
				nodes.unshift([missHintNode]);
			}
		}

		// Let rules on the speaker actor contribute nodes to the card. Each rule
		// decides independently what (if anything) to surface — chat card rendering
		// stays rule-type-agnostic.
		const ruleNodes = this.#collectRuleActivationCardNodes({
			isCritical: systemData.isCritical,
			isMiss: systemData.isMiss,
			isAttack: hasAttackRoll(systemData.activation),
			sourceItem: this.#cardSourceItem(),
			origin: originIdentifierOfCard(this),
			delivery: this.#attackDelivery(),
		});
		if (ruleNodes.length > 0) {
			nodes.push(ruleNodes);
		}

		return nodes;
	}

	/** The item the card was made with, or null when it is not found. */
	#cardSourceItem(): { type?: string } | null {
		const uuid = (this.flags?.[SYSTEM_ID] as { itemUuid?: unknown } | undefined)?.itemUuid;
		if (typeof uuid !== 'string' || !uuid) return null;
		return fromUuidSync(uuid as never, { strict: false }) as { type?: string } | null;
	}

	#collectRuleActivationCardNodes(context: {
		isCritical: boolean;
		isMiss: boolean;
		isAttack: boolean;
		sourceItem: { type?: string } | null;
		origin: string | undefined;
		delivery: AttackDelivery;
	}): EffectNode[] {
		type CardNodeRule = { getActivationCardNodes?: (ctx: typeof context) => EffectNode[] };
		const actorId = this.speaker?.actor;
		const actor = actorId ? game.actors?.get(actorId) : null;
		const rules = [
			...((actor as unknown as { rules?: CardNodeRule[] } | null)?.rules ?? []),
			...originOwnerRules<CardNodeRule>(actor, originOfCard(this)),
		];
		if (rules.length === 0) return [];

		const contributed: EffectNode[] = [];
		for (const rule of rules) {
			contributed.push(...(rule.getActivationCardNodes?.(context) ?? []));
		}
		return contributed;
	}

	/**
	 * The attack's own step finds no target on an area or a roll with two or more
	 * targets. A target's no-damage row is added here, for every target the card has.
	 */
	protected override async _preCreate(
		...args: Parameters<ChatMessage['_preCreate']>
	): ReturnType<ChatMessage['_preCreate']> {
		const allowed = await super._preCreate(...args);
		if (allowed === false) return allowed;
		const eventOffers = this.#eventOfferChanges(this.flags, undefined);
		if (eventOffers) this.updateSource({ 'system.movementOffers': eventOffers } as never);
		if (this.isActivationCard()) {
			const { incomingReactions } = this.#noDamageRowChanges(
				(this.system as ActivationCardSystemData).targets ?? [],
			);
			if (incomingReactions) {
				this.updateSource({ 'system.incomingReactions': incomingReactions } as Record<
					string,
					unknown
				>);
			}
		}
		const formLooks = addedFormLooks(this.system);
		if (formLooks.length > 0) {
			this.updateSource({ flags: { [SYSTEM_ID]: { [FORM_LOOKS_FLAG]: formLooks } } } as never);
		}
		return allowed;
	}

	protected override async _preUpdate(
		...args: Parameters<ChatMessage['_preUpdate']>
	): ReturnType<ChatMessage['_preUpdate']> {
		const allowed = await super._preUpdate(...args);
		if (allowed === false) return allowed;
		// Foundry hands `_preUpdate` the changes expanded.
		const changed = args[0] as {
			flags?: Record<string, { events?: unknown } | undefined>;
			system?: { movementOffers?: MovementOffer[] };
		};
		const flags = changed.flags?.[SYSTEM_ID]?.events ? changed.flags : this.flags;
		const eventOffers = this.#eventOfferChanges(flags, changed.system?.movementOffers);
		if (eventOffers) changed.system = { ...changed.system, movementOffers: eventOffers };
		const formLooks = addedFormLooks(changed.system, this.system);
		if (formLooks.length > 0) {
			const flag = { [FORM_LOOKS_FLAG]: [...formLooksOf(this), ...formLooks] };
			changed.flags = { ...changed.flags, [SYSTEM_ID]: { ...changed.flags?.[SYSTEM_ID], ...flag } };
		}
		return allowed;
	}

	/**
	 * The offers of the card's Events lines that its offers lack. A line's offers live on the card,
	 * so the tokens carry them; a write of the offers never drops them.
	 */
	#eventOfferChanges(
		flags: Record<string, unknown> | undefined,
		offers: MovementOffer[] | undefined,
	): MovementOffer[] | null {
		if (!cardSchemaHas(this.type, 'movementOffers')) return null;
		const events = (flags?.[SYSTEM_ID] as { events?: unknown } | undefined)?.events;
		if (!Array.isArray(events) || events.length < 1) return null;
		const current =
			offers ?? (this.system as { movementOffers?: MovementOffer[] }).movementOffers ?? [];
		return withEventOffers(current, events as CardEvent[]);
	}

	/** ------------------------------------------------------ */
	/**                     Data Prep                          */
	/** ------------------------------------------------------ */
	override prepareDerivedData() {
		super.prepareDerivedData();
	}

	async addSelectedTokensAsTargets(): Promise<ChatMessage | undefined> {
		if (!this.isActivationCard()) {
			ui.notifications?.warn('Cannot open a target management window for this message type.');
			return;
		}

		const selectedTokens = canvas.tokens?.controlled ?? [];

		if (!selectedTokens.length) {
			ui.notifications?.error('No tokens selected');
			return;
		}

		return this.#addTargets(selectedTokens);
	}

	async addTargetedTokensAsTargets(): Promise<ChatMessage | undefined> {
		if (!this.isActivationCard()) {
			ui.notifications?.warn('Cannot open a target management window for this message type.');
			return;
		}

		const targetedTokens = Array.from(game.user?.targets ?? []);

		if (!targetedTokens.length) {
			ui.notifications?.error('No tokens targeted');
			return;
		}

		return this.#addTargets(targetedTokens);
	}

	/**
	 * Add tokens contained within a placed AoE Region to this card's targets.
	 * Tokens are contained when their center point lies inside the region.
	 *
	 * Unlike the selected/targeted variants, which record a deliberate user
	 * pick, this one sweeps the canvas — so it must exclude what the user could
	 * not have picked. Hidden tokens are the important case: their uuids would
	 * otherwise be written into a public card's targets, disclosing creatures
	 * the GM is keeping off the board. Defeated tokens are dropped as noise.
	 */
	async addTokensInRegionAsTargets(region: RegionDocument): Promise<ChatMessage | undefined> {
		if (!this.isActivationCard()) return;

		const containedTokens = (canvas.tokens?.placeables ?? []).filter((token) => {
			if (token.document.hidden) return false;
			if (isTokenDefeated(token)) return false;

			return region.testPoint({
				x: token.center.x,
				y: token.center.y,
				elevation: token.document.elevation,
			});
		});

		if (!containedTokens.length) return;
		return this.#addTargets(containedTokens);
	}

	async #addTargets(newTargets: Token[]): Promise<ChatMessage | undefined> {
		if (!this.isActivationCard()) return;

		const added = newTargets.map((token) => token.document.uuid).filter((uuid) => uuid !== null);
		if (!this.#noDamageRowChanges(this.#targetsWith(added)).incomingReactions) {
			return this.#writeAddedTargets(added);
		}
		// The queue orders writes on this client only. The task reads the card when it
		// runs, so a GM write that lands while it waits stays. A write from another
		// client between that read and this write can still be lost.
		return queueReactionWrite(this.id ?? '', () => this.#writeAddedTargets(added));
	}

	#targetsWith(added: readonly string[]): string[] {
		const existing = (this.system as unknown as ActivationCardSystemData).targets || [];
		return [...new Set([...existing, ...added])];
	}

	#writeAddedTargets(added: readonly string[]): Promise<ChatMessage | undefined> {
		const targets = this.#targetsWith(added);
		return this.update({
			system: {
				targets,
				...this.#noDamageRowChanges(targets),
				...this.#movementOfferChanges({ targets }),
			},
		} as Record<string, unknown>) as Promise<ChatMessage | undefined>;
	}

	/**
	 * The card's rows once these targets give it a new no-damage row. Empty when no
	 * row is new, or for a card type that has no field for them. A minion group
	 * card shows no such rows.
	 */
	#noDamageRowChanges(targets: readonly string[]): {
		incomingReactions?: IncomingReactionEntry[];
	} {
		if (targets.length === 0 || !cardSchemaHas(this.type, 'incomingReactions')) return {};
		if (this.isMinionGroupAttackCard()) return {};
		const current = this.#incomingReactionEntries();
		const entries = this.cardRerolls.withNoDamageEntries(targets, current);
		return entries.length === current.length ? {} : { incomingReactions: entries };
	}

	/**
	 * The card's Movement Offers once its targets or its outcome change. Empty
	 * for a card type that has no field for them.
	 */
	#movementOfferChanges(changes: Record<string, unknown>): { movementOffers?: MovementOffer[] } {
		if (!cardSchemaHas(this.type, 'movementOffers')) return {};
		const system = { ...(this.system as object), ...changes } as OfferCard['system'];
		return {
			movementOffers: reconcileMovementOffers({
				speaker: this.speaker,
				flags: this.flags as OfferCard['flags'],
				system,
			}),
		};
	}

	/** Whether this client may press the card's Roll Damage button. */
	canRollDeferredDamage(): boolean {
		if (!this.isActivationCard()) return false;
		return game.user?.isGM === true || this.author?.id === game.user?.id;
	}

	/**
	 * Roll a damage node the activation deliberately left unrolled, and put the
	 * result on the card so Apply Damage picks it up like any other packet.
	 *
	 * A DamageRoll, so the node's `canCrit` and `canMiss` mean something: the
	 * Core Rules give every single-target attack a primary die that misses on a 1
	 * and crits on its maximum, and only `DamageRoll` reads those two flags. The
	 * card's own `isCritical` and `isMiss` are restated from the result, because
	 * the activation posted before there was a roll to read them from.
	 *
	 * Runs on the clicking client rather than being routed to the primary GM the
	 * way the incoming-reaction resolvers are: a chat message is updatable by its
	 * author or a GM, and the button is offered to nobody else. `update()`
	 * rewrites `rolls` wholesale, so two of them clicking in the same instant
	 * leaves whichever landed last, matching the node the same call wrote.
	 */
	async rollDeferredDamage(nodeId: string): Promise<void> {
		if (!this.canRollDeferredDamage()) return;

		const systemData = this.system as unknown as ActivationCardSystemData;
		const activation = (systemData.activation ?? { effects: [] }) as Record<string, unknown>;

		// Resolved before rolling so a node that is ineligible — or that another
		// click already rolled — costs no dice. `buildDeferredDamagePatch` runs
		// the same check again on the tree it patches, which is what actually
		// settles a race; this only avoids the wasted roll.
		const node = findRollableDeferredDamageNode(activation, nodeId);
		if (!node) return;

		const speakerActorId = this.speaker?.actor;
		const actor = speakerActorId ? (game.actors?.get(speakerActorId) ?? null) : null;
		checkFormulaReferences(node.formula, actor, {});
		const roll = new DamageRoll(
			node.formula || '0',
			(actor?.getRollData() ?? {}) as DamageRoll.Data,
			{
				canCrit: node.canCrit ?? true,
				canMiss: node.canMiss ?? true,
				rollMode: node.rollMode ?? 0,
				primaryDieValue: 0,
				primaryDieModifier: 0,
			} as DamageRoll.Options,
		);
		await roll.evaluate();
		// The card shows the result only after the dice land.
		await showDiceAnimation(roll, this.id ?? undefined);

		const patched = buildDeferredDamagePatch(
			activation,
			((this._source as { rolls?: string[] }).rolls ?? []) as string[],
			nodeId,
			roll.toJSON() as unknown as Record<string, unknown>,
		);
		if (!patched) return;

		const outcome = {
			activation: patched.activation,
			isCritical: roll.isCritical === true,
			isMiss: roll.isMiss === true,
		};
		// Item use gave refills for the outcome the card had before this roll.
		const critTriggers = systemData.discardedCritTriggers === true;
		const recoveryChange = rerollRecoveryChange(systemData, outcome, critTriggers);
		const isPrimaryRoll = isPrimaryDeferredRoll(patched.activation, nodeId);
		const rerolls = isPrimaryRoll ? this.cardRerolls.deferredRollRerolls(roll) : null;
		await this.update({
			rolls: patched.rolls,
			...SKIP_DICE_SO_NICE,
			system: {
				...outcome,
				...(isPrimaryRoll ? { rerolls: [] } : {}),
				...(rerolls ? { incomingReactions: rerolls.entries } : {}),
				...this.#movementOfferChanges(outcome),
			},
		} as Record<string, unknown>);

		await this.cardRerolls.followChargeRecovery(recoveryChange);
		if (rerolls) {
			await this.cardRerolls.runAutomaticReroll({
				automatic: rerolls.automatic,
				entries: rerolls.entries,
				discardedCritTriggers: critTriggers,
				outcome: { outcome, forcedMiss: false },
			});
		}
	}

	/**
	 * This card is the first attack against the creature since its owner's turn
	 * started. Reading the stamp does not spend it.
	 */
	#halvesFirstAttack(actor: Actor.Implementation): boolean {
		const systemData = this.system as unknown as ActivationCardSystemData;
		if (!hasAttackRoll(systemData.activation)) return false;
		if (foundry.utils.getProperty(actor.system, HALVE_FIRST_ATTACK_PATH) !== true) return false;
		return decideFirstAttackHalve({
			stamp: readFirstAttackHalveStamp(actor),
			combatId: currentFirstAttackCombatId(),
			messageId: this.id,
		});
	}

	/** The token the card speaks for, else the attacker's own token. */
	#attackerToken(sourceActor: Actor.Implementation | null): unknown {
		const { scene, token } = this.speaker ?? {};
		const spoken = scene && token ? game.scenes?.get(scene)?.tokens.get(token) : null;
		return spoken ?? (sourceActor ? sideTokenOf(sourceActor as never) : null);
	}

	/** The attack uses each target's first-attack halve, hit or miss. */
	async claimFirstAttackHalves(): Promise<void> {
		for (const token of cardTargetTokens<{ actor?: Actor.Implementation | null }>(this)) {
			const { actor } = token;
			if (actor && this.#halvesFirstAttack(actor)) await rememberFirstAttackHalve(actor, this.id);
		}
	}

	/**
	 * A card that stored no targets takes the user's current ones, through the
	 * same write as the crosshairs button. An empty selection is left alone, so
	 * Apply still gives its own "no targets" warning.
	 */
	async #adoptCurrentTargetsWhenEmpty(): Promise<void> {
		if (!this.isActivationCard()) return;
		const stored = (this.system as ActivationCardSystemData).targets ?? [];
		if (stored.length > 0) return;
		if ((game.user?.targets?.size ?? 0) < 1) return;
		await this.addTargetedTokensAsTargets();
	}

	/**
	 * Apply one packet's worth of damage. Kept for the callers that own a single
	 * node's damage (the minion group attack card), and routed through the same
	 * path as `applyAllDamage` so a card's damage resolves by one set of rules
	 * rather than two.
	 */
	async applyDamage(value: number, options?: DamageApplyOptions): Promise<void> {
		if (!this.isActivationCard()) return;
		if (!game.user?.isGM || this.cardRerolls.pendingKeep()) return;

		if (options?.outcome === 'noDamage') {
			ui.notifications?.info(localize('NIMBLE.chat.noDamageToApply'));
			return;
		}

		const damage = Math.floor(Number(value));
		if (!Number.isFinite(damage) || damage <= 0) {
			ui.notifications?.info(localize('NIMBLE.chat.noDamageToApply'));
			return;
		}

		await this.#applyDamagePackets([{ value: damage, options: options ?? {} }]);
	}

	/**
	 * Apply every damage packet the card currently surfaces, in one pass. The
	 * target's flat reduction and banked one-shot reduction then resolve once for
	 * the attack instead of once per packet, and `damageApplied` fires once per
	 * target rather than once per target per packet.
	 */
	async applyAllDamage(): Promise<void> {
		if (!this.isActivationCard() || this.cardRerolls.pendingKeep()) return;
		if (!this.mayApplyCardDamage()) {
			ui.notifications?.warn(localize('NIMBLE.chat.cannotApplyDamage'));
			return;
		}
		if (game.user?.isGM !== true) {
			if (this.id) await requestApplyCardDamage({ messageId: this.id });
			return;
		}
		await this.#applyAllDamageNow();
	}

	/**
	 * Runs on the GM's client. A player who owns a target asks for this over the
	 * socket; calling it anywhere else does nothing.
	 */
	async applyAllDamageRequested(requester: CardRequester): Promise<boolean> {
		if (game.user?.isGM !== true) return false;
		if (!this.isActivationCard()) return false;
		const refusal = this.#damageRequestRefusal(requester);
		if (refusal) {
			rejectCardRequest({ messageId: this.id ?? '', userId: requester.userId, reasonKey: refusal });
			return false;
		}
		const queuedRefusal = await this.#applyAllDamageNow({ notify: false });
		if (queuedRefusal) {
			rejectCardRequest({
				messageId: this.id ?? '',
				userId: requester.userId,
				reasonKey: queuedRefusal,
			});
			return false;
		}
		return true;
	}

	#damageRequestRefusal(requester: CardRequester): string | null {
		if (!this.mayApplyDamageFor(requester)) return 'NIMBLE.chat.cannotApplyDamage';
		if (this.cardRerolls.pendingKeep()) return 'NIMBLE.chat.incomingReactions.keepFirst';
		if (this.isDamageApplied()) return 'NIMBLE.chat.damageAlreadyApplied';
		if (this.#applicableDamagePackets().length < 1) return 'NIMBLE.chat.noDamageToApply';
		return null;
	}

	/** The refusal key when the card could not apply, or null. */
	async #applyAllDamageNow({ notify = true } = {}): Promise<string | null> {
		if (!this.isActivationCard()) return 'NIMBLE.chat.cannotApplyDamage';
		const refusal = await this.#applyDamagePackets(() => this.#applicableDamagePackets(), true);
		if (refusal && notify) {
			if (refusal === 'NIMBLE.chat.noDamageToApply') ui.notifications?.info(localize(refusal));
			else ui.notifications?.warn(localize(refusal));
		}
		return refusal;
	}

	/** The GM, or a player who owns one of the card's targets. */
	mayApplyCardDamage(): boolean {
		return this.#mayApplyDamage(game.user ?? null, false);
	}

	/** The same rule for a requester. A GM's request may not come over the socket. */
	mayApplyDamageFor(requester: CardRequester): boolean {
		const user = game.users?.get(requester.userId) ?? null;
		return this.#mayApplyDamage(user, requester.viaSocket);
	}

	#mayApplyDamage(user: { id?: string; isGM?: boolean } | null, viaSocket: boolean): boolean {
		if (!this.isActivationCard() || !user) return false;
		if (user.isGM === true) return viaSocket !== true;
		const targets = (this.system as ActivationCardSystemData).targets || [];
		const owner = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
		return targets.some((uuid) => {
			const actor = actorOfToken(uuid);
			if (!actor) return false;
			if (user.id && user.id === game.user?.id) return actor.isOwner === true;
			return actor.testUserPermission?.(user as User, owner) === true;
		});
	}

	/** Whether this card already recorded the damage it removed. */
	isDamageApplied(): boolean {
		return this.#appliedDamageRecord() !== null;
	}

	/** The recorded damage for one target, or null when this card never applied it. */
	appliedDamageFor(uuid: string): AppliedDamageTarget | null {
		return this.#appliedDamageRecord()?.targets.find((entry) => entry.uuid === uuid) ?? null;
	}

	#appliedDamageRecord(): AppliedDamageRecord | null {
		if (!this.isActivationCard()) return null;
		const record = (this.system as ActivationCardSystemData).appliedDamage;
		if (!record || !Array.isArray(record.targets) || record.targets.length < 1) return null;
		return record;
	}

	/** The card's damage packets that would actually remove HP. */
	#applicableDamagePackets(): DamagePacket[] {
		return this.#collectApplicableDamageRolls().filter(
			({ value, options }) => options.outcome !== 'noDamage' && Number.isFinite(value) && value > 0,
		);
	}

	/** Apply the damage to each target and mark them applied. Null when nothing was applied. */
	async #applyDamageToTargets(packets: DamagePacket[], recordApplied = false) {
		// The public entry points already gated on `isActivationCard()`; that
		// narrowing does not survive the hop into this method.
		const systemData = this.system as unknown as ActivationCardSystemData;
		const targets = systemData.targets || [];
		const sourceActorId = this.speaker?.actor;
		const sourceActor = sourceActorId ? (game.actors?.get(sourceActorId) ?? null) : null;
		const damageApplicationPlan = buildDamageApplicationPlan({
			targets,
			packets,
			noDamageTargets: noDamageTargetsOf(systemData),
			defendEffects: defendEffectsOf(systemData),
			areaMaximizeFor: areaMaximizeOf(
				systemData,
				(this.constructor as typeof ChatMessage).getSpeakerActor(this.speaker) as Actor | null,
			),
			firstAttackHalveFor: (actor) => this.#halvesFirstAttack(actor),
		});
		if (!damageApplicationPlan.hasTargets) {
			ui.notifications?.warn(localize('NIMBLE.chat.noTargetsSelected'));
			return null;
		}

		// Banked one-shot reductions are spent by this application even when they
		// absorb the damage entirely, so consume them before the zero-damage exit.
		for (const bankedActor of damageApplicationPlan.bankedReductionActors) {
			await clearBankedDamageReduction(bankedActor);
		}
		const critSavers = this.#critSaversAtZero(damageApplicationPlan);
		for (const actor of critSavers) {
			void requestSaves(this as never, actor as never, 'critReceived');
		}

		if (damageApplicationPlan.applicableTargets.length < 1) {
			const reached =
				damageApplicationPlan.bankedReductionActors.length > 0 || critSavers.length > 0;
			if (recordApplied && reached) {
				const records = unchangedDamageRecords(damageApplicationPlan.considered);
				if (records.length > 0) await this.update(appliedDamageUpdate(records));
			}
			if (critSavers.length < 1) ui.notifications?.info(localize('NIMBLE.chat.noDamageToApply'));
			return null;
		}

		const sourceItemId = (this.flags?.[SYSTEM_ID] as { itemId?: string } | undefined)?.itemId;
		const sourceItem = sourceItemId ? (sourceActor?.items?.get(sourceItemId) ?? null) : null;

		const recoil = this.cardDamageBack.recoilRules();
		const hurt: Array<Parameters<CardDamageBack['afterDamage']>[0][number]> = [];
		const records: AppliedDamageTarget[] = [];
		const killed: unknown[] = [];
		for (const entry of damageApplicationPlan.considered) {
			const target = entry.application;
			const previousHp = hpOf(entry.actor);
			const previousTempHp = tempHpOf(entry.actor);
			const undoTo = recordApplied
				? hpForUndo(entry.actor, { hp: previousHp, tempHp: previousTempHp })
				: null;
			if (target) {
				hurt.push({
					actor: target.actor as unknown as (typeof hurt)[number]['actor'],
					taken: target.adjustedDamage,
					// Read before the damage: the hit can take the temp HP, and with them the link.
					tempHp: this.cardDamageBack.beforeDamage(
						target.actor as unknown as (typeof hurt)[number]['actor'],
						{ isCritical: systemData.isCritical === true },
					),
				});

				const halved = this.#halvesFirstAttack(target.actor);
				await withDamageCard(this.id, () => target.actor.applyDamage(target.adjustedDamage));
				if (halved && target.actor.isOwner) await rememberFirstAttackHalve(target.actor, this.id);
				await spendHeldChanges(target.usedVulnerabilities, this.#endedLines());
				if (target.usedMaximize) await spendHeldChanges([target.usedMaximize], this.#endedLines());

				const hpAfter = hpOf(target.actor);
				const wasKilled = previousHp > 0 && hpAfter === 0;

				// @ts-expect-error - nimble.damageApplied is a custom Nimble hook consumed by ruleEventDispatch
				Hooks.callAll(systemHookName('damageApplied'), {
					sourceItem,
					sourceActor,
					targetActor: target.actor,
					card: this,
					damageTypes: target.damageTypes,
					isCritical: systemData.isCritical,
					isMiss: systemData.isMiss,
					discardedCritTriggers: systemData.discardedCritTriggers === true,
					discardedCritTriggersFired: systemData.discardedCritTriggersFired === true,
				});

				if (wasKilled) {
					killed.push(fromUuidSync(target.tokenUuid));
					await giveMarkedDeathRecovery(target.actor, sourceItem);
					const attacker = (this as unknown as { actor: Actor.Implementation | null }).actor;
					if (attacker) {
						// @ts-expect-error Custom hook
						Hooks.call('nimbleKillApplied', attacker, target.actor);
					}
					await offerHalfDamageOnKill({
						sourceItem,
						killedToken: fromUuidSync(target.tokenUuid),
						attackerToken: this.#attackerToken(sourceActor),
						rolled: target.rolledDamage,
						deal: (actor, amount) =>
							withDamageCard(this.id, () =>
								dealDamage(actor, amount, {
									damageTypes: target.damageTypes,
									card: this,
									sourceUuid: sourceActor?.uuid ?? null,
								}),
							),
					});
				}
			}

			if (undoTo) {
				const { hp, tempHp } = undoTo();
				records.push({
					uuid: entry.uuid,
					tokenName: entry.tokenName,
					amount: target?.adjustedDamage ?? 0,
					previousHp: hp,
					newHp: hpOf(entry.actor),
					previousTempHp: tempHp,
					newTempHp: tempHpOf(entry.actor),
				});
			}
		}

		await giveEnemyKillRecovery(
			this,
			sourceActor,
			this.#attackerToken(sourceActor),
			killed,
			sourceItem,
		);
		await this.#markDamageApplied(targets, recordApplied ? records : undefined);
		return { damageApplicationPlan, hurt, recoil, sourceActor, sourceItem };
	}

	/**
	 * A whole-card apply passes a getter, so the packets and its guards are read
	 * in the queue, after the targets are adopted. Returns the refusal key, or null.
	 */
	async #applyDamagePackets(
		packets: DamagePacket[] | (() => DamagePacket[]),
		recordApplied = false,
	): Promise<string | null> {
		// Before the plan is built, and before the reaction queue: adopting from
		// inside that queue would wait on itself.
		await this.#adoptCurrentTargetsWhenEmpty();
		let refusal: string | null = null;
		// The plan reads the Defends, so a Defend request waits until the targets are marked applied.
		const applied = await queueReactionWrite(this.id ?? '', () => {
			if (recordApplied) {
				if (this.cardRerolls.pendingKeep()) refusal = 'NIMBLE.chat.incomingReactions.keepFirst';
				else if (this.isDamageApplied()) refusal = 'NIMBLE.chat.damageAlreadyApplied';
			}
			const current = typeof packets === 'function' ? packets() : packets;
			if (!refusal && current.length < 1) refusal = 'NIMBLE.chat.noDamageToApply';
			if (refusal) return Promise.resolve(null);
			return this.#applyDamageToTargets(current, recordApplied);
		});
		if (!applied) return refusal;
		const { damageApplicationPlan, hurt, recoil, sourceActor, sourceItem } = applied;
		const systemData = this.system as unknown as ActivationCardSystemData;

		const attackRoll = (this.rolls ?? []).find((roll) => roll instanceof DamageRoll) as
			| DamageRoll
			| undefined;
		await this.cardDamageBack.afterDamage(
			hurt,
			{
				isCritical: systemData.isCritical === true,
				critDiceTotal: attackRoll?.critDiceTotal ?? 0,
			},
			recoil,
		);
		const speakerActor = (this.constructor as typeof ChatMessage).getSpeakerActor(this.speaker);
		await applyHitConditions({
			attacker: speakerActor,
			item: sourceItem,
			hurt: damageApplicationPlan.applicableTargets.map((target) => target.actor),
			isCritical: systemData.isCritical === true,
			isMiss: systemData.isMiss === true,
		});
		await sendCritBack({
			card: this,
			sourceActor,
			sourceItem: sourceItem,
			hurt: damageApplicationPlan.applicableTargets.map((target) => target.actor),
			heroTokenUuid:
				this.speaker?.scene && this.speaker.token
					? `Scene.${this.speaker.scene}.Token.${this.speaker.token}`
					: (sourceActor?.getActiveTokens?.()[0]?.document?.uuid ?? null),
		});
		if (owesCritTriggers(systemData)) {
			await this.update({ 'system.discardedCritTriggersFired': true } as Record<string, unknown>);
		}

		for (const tokenName of damageApplicationPlan.zeroDamageTargetNames) {
			ui.notifications?.info(
				localize('NIMBLE.chat.targetSkippedZeroDamage', {
					tokenName,
				}),
			);
		}
		return null;
	}

	/**
	 * One write: a Defend closes for each target, a card with a no-damage row or
	 * a Remove keeps the record that its damage is applied, and a whole-card
	 * apply stores what each target lost.
	 */
	async #markDamageApplied(targets: string[], records?: AppliedDamageTarget[]): Promise<void> {
		const system = this.system as unknown as {
			damageApplied?: boolean;
			damageAppliedTo?: unknown;
		};
		const update: Record<string, unknown> = {};
		let added: string[] = [];
		if (Array.isArray(system.damageAppliedTo)) {
			const applied = damageAppliedTo(system);
			added = [...new Set(targets.filter((uuid) => !applied.has(uuid)))];
			if (added.length > 0) update['system.damageAppliedTo'] = [...applied, ...added];
		}
		const hasNoDamage =
			resultChangesOf(system).some((change) => change.change === 'noDamage') ||
			this.#incomingReactionEntries().some((entry) => entry.use === 'result');
		const setsDamageApplied = system.damageApplied !== true && hasNoDamage;
		if (setsDamageApplied) update['system.damageApplied'] = true;
		if (records && records.length > 0) {
			Object.assign(
				update,
				appliedDamageUpdate(records, { appliedTo: added, damageApplied: setsDamageApplied }),
			);
		}
		if (Object.keys(update).length > 0) await this.update(update);
	}

	canApplyDamage(value: number, options?: DamageApplyOptions): boolean {
		if (!this.isActivationCard() || this.cardRerolls.pendingKeep()) return false;
		if (options?.outcome === 'noDamage') return false;

		const damage = Math.floor(Number(value));
		if (!Number.isFinite(damage) || damage <= 0) return false;

		return this.#canApplyPackets([{ value: damage, options: options ?? {} }]);
	}

	/** Whether the card's single Apply Damage control should be live. */
	canApplyAllDamage(): boolean {
		if (!this.isActivationCard() || this.cardRerolls.pendingKeep()) return false;
		if (!this.mayApplyCardDamage() || this.isDamageApplied()) return false;

		const packets = this.#applicableDamagePackets();
		if (packets.length < 1) return false;

		return this.#canApplyPackets(packets);
	}

	#canApplyPackets(packets: DamagePacket[]): boolean {
		const systemData = this.system as unknown as ActivationCardSystemData;
		const targets = systemData.targets || [];
		const damageApplicationPlan = buildDamageApplicationPlan({
			targets,
			packets,
			noDamageTargets: noDamageTargetsOf(systemData),
			defendEffects: defendEffectsOf(systemData),
			firstAttackHalveFor: (actor) => this.#halvesFirstAttack(actor),
		});
		if (!damageApplicationPlan.hasTargets) return true;
		// A pending banked reduction is spent by clicking Apply even when it
		// absorbs the attack entirely, so the button must stay live for it.
		return (
			damageApplicationPlan.applicableTargets.length > 0 ||
			damageApplicationPlan.bankedReductionActors.length > 0 ||
			this.#critSaversAtZero(damageApplicationPlan).length > 0
		);
	}

	/** A crit still hits a target it deals 0 damage: the targets that it asks for a save. */
	#critSaversAtZero(plan: DamageApplicationPlan): HpMutableActor[] {
		const systemData = this.system as unknown as ActivationCardSystemData;
		if (!systemData.isCritical || systemData.isMiss) return [];
		return plan.zeroDamageActors.filter((actor) => asksSave(actor as never, 'critReceived'));
	}

	/**
	 * Collect the damage rolls currently surfaced on this card that carry an
	 * Apply Damage action: the top-level `damage` / `damageOutcome` nodes for the
	 * resolved hit/miss/crit context. Save-gated damage is intentionally excluded
	 * because its per-target outcome is unknown until each target rolls its save.
	 *
	 * Each entry mirrors what `RollSummary` forwards to `applyDamage`: the
	 * outcome-scaled value plus the options needed for armor adjustment.
	 */
	#collectApplicableDamageRolls({ userNodeId }: { userNodeId?: string } = {}): Array<{
		value: number;
		options: DamageApplyOptions;
	}> {
		const entries: Array<{ value: number; options: DamageApplyOptions }> = [];
		if (this.isMinionGroupAttackCard()) {
			const total = Math.max(0, Math.floor(Number(this.system.totalDamage ?? 0)));
			return [{ value: total, options: { outcome: total > 0 ? 'fullDamage' : 'noDamage' } }];
		}
		const system = this.system as unknown as ActivationCardSystemData;
		const isMiss = system.isMiss === true;

		for (const group of this.effectNodes) {
			for (const node of group) {
				if (node.type !== 'damage' && node.type !== 'damageOutcome') continue;
				const forUser =
					node.type === 'damageOutcome' && (node as DamageOutcomeNode).recipient === 'self';
				if (!userNodeId && forUser) continue;
				if (userNodeId && (!forUser || node.id !== userNodeId)) continue;

				const roll = (node as { roll?: Record<string, unknown> }).roll;
				if (!roll || typeof roll.class !== 'string') continue;

				const outcome: DamageApplyOutcome =
					node.type === 'damageOutcome'
						? (node as DamageOutcomeNode).outcome
						: isMiss
							? 'noDamage'
							: 'fullDamage';

				const { forTarget, sharesAttackRoll } = node as {
					forTarget?: string;
					sharesAttackRoll?: boolean;
				};
				const nodeMultiplier = (node as { damageMultiplier?: number }).damageMultiplier ?? 1;
				const multiplier = (outcome === 'halfDamage' ? 0.5 : 1) * nodeMultiplier;
				const rollTotal = Number(roll.total ?? 0);
				const value = Math.ceil((Number.isFinite(rollTotal) ? rollTotal : 0) * multiplier);

				entries.push({
					value,
					options: {
						damageType: (node as { damageType?: string }).damageType,
						ignoreArmor: (node as { ignoreArmor?: boolean }).ignoreArmor,
						...lowerArmorStepsOf(node),
						...((node as { modifierOnly?: boolean }).modifierOnly ? { modifierOnly: true } : {}),
						outcome,
						...(nodeMultiplier !== 1 ? { damageMultiplier: nodeMultiplier } : {}),
						roll: (sharesAttackRoll
							? { ...roll, isCritical: system.isCritical === true }
							: roll) as unknown as DamageRoll.SerializedData,
						isCritical:
							typeof roll.isCritical === 'boolean'
								? roll.isCritical
								: sharesAttackRoll
									? system.isCritical === true
									: undefined,
						attackIsCritical: system.isCritical === true,
						...(forTarget ? { forTarget } : {}),
					},
				});
			}
		}

		return entries;
	}

	/**
	 * Per damage component, what a single target actually takes and why: the
	 * rolled damage, the resolved damage after that target's armor, immunities,
	 * vulnerabilities, resistances and reductions, and the localized reasons for
	 * the difference. Returns null when the card has no applicable damage rolls
	 * (healing / condition / save-gated cards) or the target has no actor.
	 */
	getDamageBreakdownForTarget(targetUuid: string): TargetDamageBreakdown | null {
		if (!this.isActivationCard()) return null;

		const damageRolls = packetsFor(this.#applicableDamagePackets(), targetUuid);
		if (damageRolls.length < 1) return null;

		const tokenDocument = fromUuidSync(targetUuid) as TokenDocument | null;
		const actor = tokenDocument?.actor as Actor.Implementation | null;
		if (!actor) return null;

		// Deliberately the same resolver `applyAllDamage` runs, so the number this
		// previews and the number the GM removes cannot drift apart.
		const defend = defendEffectsOf(this.system).get(targetUuid);
		const attacker = (this.constructor as typeof ChatMessage).getSpeakerActor(
			this.speaker,
		) as Actor | null;
		const maximize = areaMaximizeOf(this.system as never, attacker)?.(actor);
		const packets = maximize ? maximizedPackets(damageRolls) : damageRolls;
		const { components, total } = resolveDamageForActor(actor, packets, {
			defend,
			firstAttackHalve: this.#halvesFirstAttack(actor),
		});
		if (noDamageTargetsOf(this.system).has(targetUuid) || defend?.zero) {
			return {
				total: 0,
				components: components.map((component) => ({
					...component,
					adjustedDamage: 0,
					modifiers: [],
				})),
			};
		}
		return { components, total };
	}

	/**
	 * What this card's damage removes from a token's actor with a Defend of
	 * `defend` (armor, or the full effect). The token does not have to be a
	 * target yet: an Interpose makes the hero the new target.
	 */
	previewDamageFor(tokenUuid: string, defend: DefendDamage = 0): number | null {
		if (!this.isActivationCard()) return null;
		const packets = packetsFor(this.#applicableDamagePackets(), tokenUuid);
		if (packets.length < 1) return null;
		const actor = (fromUuidSync(tokenUuid) as TokenDocument | null)?.actor as
			| Actor.Implementation
			| null
			| undefined;
		if (!actor) return null;
		if (noDamageTargetsOf(this.system).has(tokenUuid)) return 0;
		if (typeof defend !== 'number' && defend.zero) return 0;
		return resolveDamageForActor(actor, packets, {
			defend,
			firstAttackHalve: this.#halvesFirstAttack(actor),
		}).total;
	}

	/** A missed attack as a hit on this creature: its defenses read the same damage. */
	#missedDamageOn(
		creatureUuid: string,
	): (ResolvedDamageForActor & { actor: HpMutableActor }) | null {
		const actor = fromUuidSync(creatureUuid) as HpMutableActor | null;
		if (!actor) return null;
		const packets = this.#collectApplicableDamageRolls()
			.filter(({ value }) => Number.isFinite(value) && value > 0)
			.map(({ value, options }) => ({
				value,
				options: {
					...options,
					outcome: options.outcome === 'noDamage' ? ('fullDamage' as const) : options.outcome,
				},
			}));
		return packets.length > 0 ? { ...resolveDamageForActor(actor, packets), actor } : null;
	}

	/** The Events strip of this card, for the ended lines of what the damage used up. */
	#endedLines() {
		return { add: (events: CardEvent[]) => addCardEvents(this, events) };
	}

	/** The token of the creature that used the item: the card's speaker, or its first token. */
	#userTokenUuid(): string | null {
		const { scene, token } = this.speaker ?? {};
		if (scene && token) return `Scene.${scene}.Token.${token}`;
		const actor = (this.constructor as typeof ChatMessage).getSpeakerActor(this.speaker) as {
			getActiveTokens?: () => { document?: { uuid?: string } }[];
		} | null;
		return actor?.getActiveTokens?.()[0]?.document?.uuid ?? null;
	}

	/** The packets of one outcome that the user takes, while the card shows that outcome. */
	#userDamagePackets(nodeId: string): DamagePacket[] {
		return this.#collectApplicableDamageRolls({ userNodeId: nodeId }).filter(
			({ value, options }) => options.outcome !== 'noDamage' && Number.isFinite(value) && value > 0,
		);
	}

	#userDamageRecord(nodeId: string): { amount: number } | null {
		const records = (this.flags?.[SYSTEM_ID] as { userDamage?: Record<string, { amount: number }> })
			?.userDamage;
		return records?.[nodeId] ?? null;
	}

	/** The creature that used the item, and its token. */
	#user(): { tokenUuid: string | null; actor: HpMutableActor | null } {
		const tokenUuid = this.#userTokenUuid();
		return { tokenUuid, actor: tokenUuid ? actorOfToken(tokenUuid) : null };
	}

	/**
	 * The damage of an outcome that the user takes, while the card shows that outcome: what it deals
	 * after the user's defenses (null without the user's token), what it dealt once taken, whether
	 * this client may click, and whether a result to keep makes it wait.
	 */
	userDamage(nodeId: string): UserDamageState | null {
		if (!this.isActivationCard()) return null;
		const packets = this.#userDamagePackets(nodeId);
		if (packets.length < 1) return null;
		const { actor } = this.#user();
		const speaker = (this.constructor as typeof ChatMessage).getSpeakerActor(this.speaker) as {
			name?: string | null;
		} | null;
		return {
			amount: actor
				? resolveDamageForActor(actor, packets, {
						firstAttackHalve: this.#halvesFirstAttack(actor),
					}).total
				: null,
			taken: this.#userDamageRecord(nodeId)?.amount ?? null,
			userName: actor?.name ?? speaker?.name ?? '',
			mayTake: mayActHere((actor ?? speaker) as never),
			waits: !!this.cardRerolls.pendingKeep(),
		};
	}

	/** The click on an outcome's button: the user takes its damage, once. */
	async applyUserDamage(nodeId: string): Promise<void> {
		if (!this.isActivationCard() || !this.id || !game.user?.id) return;
		if (game.user.isGM) {
			await this.applyUserDamageRequested(nodeId, { userId: game.user.id, viaSocket: false });
			return;
		}
		await requestApplyUserDamage({ messageId: this.id, nodeId });
	}

	/** Runs on the GM's client, for the GM or for a player who owns the user. */
	async applyUserDamageRequested(nodeId: string, requester: CardRequester): Promise<boolean> {
		if (game.user?.isGM !== true || !this.isActivationCard()) return false;
		const { tokenUuid, actor } = this.#user();
		let refusal: string | null = null;
		if (!tokenUuid || !actor) refusal = 'NIMBLE.chat.userDamage.noToken';
		else if (!mayActFor(actor, requester)) refusal = 'NIMBLE.chat.cannotApplyDamage';
		else {
			await queueReactionWrite(this.id ?? '', async () => {
				if (this.cardRerolls.pendingKeep()) refusal = 'NIMBLE.chat.incomingReactions.keepFirst';
				else if (this.#userDamageRecord(nodeId)) refusal = 'NIMBLE.chat.damageAlreadyApplied';
				const packets = refusal ? [] : this.#userDamagePackets(nodeId);
				if (!refusal && packets.length < 1) refusal = 'NIMBLE.chat.noDamageToApply';
				if (refusal) return;
				const user = actor as HpMutableActor;
				const resolved = resolveDamageForActor(user, packets, {
					firstAttackHalve: this.#halvesFirstAttack(user),
				});
				if (resolved.consumedBank) await clearBankedDamageReduction(user);
				if (resolved.total > 0) {
					await withDamageCard(this.id, () => user.applyDamage(resolved.total));
				}
				await spendHeldChanges(resolved.usedVulnerabilities, this.#endedLines());
				await this.setFlag(SYSTEM_ID, `userDamage.${nodeId}`, { amount: resolved.total });
				// Taking damage, not an attack: no attacker, no kill, no attacked triggers.
				// @ts-expect-error - nimble.damageApplied is a custom Nimble hook
				Hooks.callAll(systemHookName('damageApplied'), {
					sourceItem: null,
					sourceActor: null,
					targetActor: user,
					card: this,
					damageTypes: [...new Set(packets.map(({ options }) => options.damageType ?? ''))],
					isCritical: false,
					isMiss: false,
					selfInflicted: true,
				});
			});
		}
		if (!refusal) return true;
		if (requester.viaSocket) {
			rejectCardRequest({ messageId: this.id ?? '', userId: requester.userId, reasonKey: refusal });
		} else ui.notifications?.warn(localize(refusal));
		return false;
	}

	/** What a click would deal to the creature, or null when nothing can be dealt. */
	latchedMissDamage(creatureUuid: string): number | null {
		if (!this.isActivationCard()) return null;
		return this.#missedDamageOn(creatureUuid)?.total ?? null;
	}

	async applyLatchedMissDamage(creatureUuid: string): Promise<void> {
		if (!this.isActivationCard() || !game.user?.isGM) return;
		const resolved = this.#missedDamageOn(creatureUuid);
		if (!resolved) return;
		if (resolved.consumedBank) await clearBankedDamageReduction(resolved.actor);
		await withDamageCard(this.id, () =>
			dealDamage(resolved.actor, resolved.total, {
				damageTypes: damageTypesOf(resolved.components),
				card: this,
				sourceUuid:
					(this.constructor as typeof ChatMessage).getSpeakerActor(this.speaker)?.uuid ?? null,
			}),
		);
		await spendHeldChanges(resolved.usedVulnerabilities, this.#endedLines());
		await this.setFlag(SYSTEM_ID, LATCHED_DAMAGE_FLAG, true);
	}

	/** The name of the feature that keeps this target from taking damage, or null. */
	noDamageSourceFor(targetUuid: string): string | null {
		if (!this.isActivationCard()) return null;
		const change = noDamageTargetsOf(this.system).get(targetUuid);
		if (!change) return null;
		const item = fromUuidSync(change.itemUuid as `Item.${string}`) as { name?: string } | null;
		return item?.name || change.label;
	}

	/** Healing effects being applied on this client; the record lands only after the heal. */
	#healingInFlight = new Set<string>();

	async applyHealing(
		value: number,
		healingType?: string,
		effectId?: string,
		recipient?: 'self',
	): Promise<void> {
		if (!effectId) return this.#applyHealingNow(value, healingType, effectId, recipient);
		if (this.#healingInFlight.has(effectId)) return;
		this.#healingInFlight.add(effectId);
		try {
			await this.#applyHealingNow(value, healingType, effectId, recipient);
		} finally {
			this.#healingInFlight.delete(effectId);
		}
	}

	async #applyHealingNow(
		value: number,
		healingType?: string,
		effectId?: string,
		recipient?: 'self',
	): Promise<void> {
		if (!this.isActivationCard()) return;

		const healing = Math.floor(Math.abs(Number(value)));
		if (!Number.isFinite(healing) || healing <= 0) return;

		// Before adoption: an effect that already landed must not gain targets or run again.
		if (effectId && this.isHealingApplied(effectId)) {
			ui.notifications?.warn(game.i18n.localize('NIMBLE.chat.healingAlreadyApplied'));
			return;
		}

		// Self healing names the user. It does not read the card's target list.
		if (recipient !== 'self') await this.#adoptCurrentTargetsWhenEmpty();

		const systemData = this.system as ActivationCardSystemData;
		const self = (this.constructor as typeof ChatMessage).getSpeakerActor(this.speaker);
		const targets =
			recipient === 'self' ? (self?.uuid ? [self.uuid] : []) : systemData.targets || [];

		if (!targets.length) {
			ui.notifications?.warn(game.i18n.localize('NIMBLE.chat.noTargetsSelected'));
			return;
		}

		const healingRecord: AppliedHealingRecord = {
			effectId: effectId || `healing-${Date.now()}`,
			healingType: healingType || 'healing',
			amount: healing,
			targets: [],
			appliedAt: Date.now(),
		};

		const tempHpChoices: CardEvent[] = [];
		for (const uuid of targets) {
			const tokenDocument = fromUuidSync(uuid) as TokenDocument | null;
			const actor = actorOfHealingTarget(tokenDocument);
			if (!actor) continue;

			// Get current HP values before healing
			const hpData = foundry.utils.getProperty(actor, 'system.attributes.hp') as
				| { value?: number; temp?: number; max?: number }
				| undefined;
			const previousHp = typeof hpData?.value === 'number' ? hpData.value : 0;
			const previousTempHp = typeof hpData?.temp === 'number' ? hpData.temp : 0;

			const refused = await actor.applyHealing(healing, healingType, { quiet: true });
			if (refused) tempHpChoices.push(tempHpChoiceEvent(actor as never, refused));

			// Get new HP values after healing
			const newHpData = foundry.utils.getProperty(actor, 'system.attributes.hp') as
				| { value?: number; temp?: number }
				| undefined;
			const newHp = typeof newHpData?.value === 'number' ? newHpData.value : previousHp;
			const newTempHp = typeof newHpData?.temp === 'number' ? newHpData.temp : previousTempHp;

			healingRecord.targets.push({
				uuid,
				tokenName: tokenDocument?.name || localize('NIMBLE.ui.heroicActions.unknown'),
				previousHp,
				previousTempHp,
				newHp,
				newTempHp,
			});
		}

		if (tempHpChoices.length && !(await addCardEvents(this as never, tempHpChoices))) {
			for (const { action } of tempHpChoices) {
				const choice = action as { holderName: string; had: number; amount: number };
				ui.notifications?.warn(
					localize('NIMBLE.healingTypes.tempHealingNotGranted', {
						name: choice.holderName,
						temp: String(choice.had),
						amount: String(choice.amount),
					}),
				);
			}
		}

		// Store the healing record on the message
		if (effectId) {
			const appliedHealing = { ...(systemData.appliedHealing || {}) };
			appliedHealing[effectId] = healingRecord;

			await this.update({
				'system.appliedHealing': appliedHealing,
			} as Record<string, unknown>);
		}
	}

	/**
	 * Reverts previously applied healing by restoring HP to the snapshot taken at apply time.
	 * Note: This is snapshot-based - if something else modified HP between apply and undo,
	 * those changes will be silently overwritten when reverting to the previous values.
	 */
	async undoHealing(effectId: string): Promise<void> {
		if (!this.isActivationCard()) return;

		const systemData = this.system as ActivationCardSystemData;
		const healingRecord = systemData.appliedHealing?.[effectId];

		if (!healingRecord) {
			ui.notifications?.warn(game.i18n.localize('NIMBLE.chat.noHealingRecord'));
			return;
		}

		// Revert HP for each target
		for (const targetRecord of healingRecord.targets) {
			const tokenDocument = fromUuidSync(targetRecord.uuid) as TokenDocument | null;
			const actor = actorOfHealingTarget(tokenDocument);
			if (!actor) continue;

			if (healingRecord.healingType === 'tempHealing') {
				await actor.setTempHP(targetRecord.previousTempHp);
			} else {
				await actor.setCurrentHP(targetRecord.previousHp);
			}
		}

		// Remove the healing record from the message using Foundry's delete syntax
		await this.update({
			[`system.appliedHealing.${effectId}`]: new foundry.data.operators.ForcedDeletion(),
		} as Record<string, unknown>);

		ui.notifications?.info(game.i18n.localize('NIMBLE.chat.healingUndone'));
	}

	/** Give the healing that goes to the one who used the item, unless it waits for its button. */
	async applySelfHealing(): Promise<void> {
		if (!this.isActivationCard() || !isRuleAutomationEnabled()) return;
		for (const group of this.effectNodes) {
			for (const node of group) {
				const healing = node as HealingNode;
				if (healing.type !== 'healing' || healing.recipient !== 'self') continue;
				if (healing.waitsForClick || givenByAnEffect(this, healing.id)) continue;
				const total = Number(healing.roll?.total);
				if (total > 0) await this.applyHealing(total, healing.healingType, healing.id, 'self');
			}
		}
	}

	isHealingApplied(effectId: string): boolean {
		if (!this.isActivationCard()) return false;
		const systemData = this.system as ActivationCardSystemData;
		return !!systemData.appliedHealing?.[effectId];
	}

	/**
	 * Puts each target's HP back to the snapshot from before this card's damage.
	 * Two tokens of one actor restore once, to the HP from before either hit.
	 * Later HP changes are overwritten.
	 */
	async undoAppliedDamage(): Promise<void> {
		if (!this.isActivationCard() || game.user?.isGM !== true) return;
		await queueReactionWrite(this.id ?? '', () => this.#undoAppliedDamageNow());
	}

	async #undoAppliedDamageNow(): Promise<void> {
		const record = this.#appliedDamageRecord();
		if (!record) {
			ui.notifications?.warn(localize('NIMBLE.chat.noDamageRecord'));
			return;
		}

		const restored = new Set<HpMutableActor>();
		const missing: string[] = [];
		for (const entry of record.targets) {
			const actor = actorOfToken(entry.uuid);
			if (!actor) {
				missing.push(entry.tokenName);
				continue;
			}
			if (restored.has(actor)) continue;
			restored.add(actor);
			await actor.setCurrentHP(entry.previousHp);
			await actor.setTempHP(entry.previousTempHp);
		}
		if (missing.length > 0) {
			ui.notifications?.warn(
				localize('NIMBLE.chat.damageUndoMissingTargets', { names: missing.join(', ') }),
			);
		}

		const update: Record<string, unknown> = {
			'system.appliedDamage': new foundry.data.operators.ForcedDeletion(),
		};
		const system = this.system as unknown as { damageAppliedTo?: unknown };
		const marked = new Set(record.markedAppliedTo ?? []);
		if (marked.size > 0 && Array.isArray(system.damageAppliedTo)) {
			update['system.damageAppliedTo'] = [...damageAppliedTo(system)].filter(
				(uuid) => !marked.has(uuid),
			);
		}
		if (record.markedDamageApplied === true) update['system.damageApplied'] = false;
		await this.update(update);

		ui.notifications?.info(localize('NIMBLE.chat.damageUndone'));
	}

	async removeTarget(targetId: string): Promise<ChatMessage | undefined> {
		if (!this.isActivationCard()) {
			ui.notifications?.warn('Cannot open a target management window for this message type.');
			return;
		}

		const systemData = this.system as ActivationCardSystemData;
		const existingTargets = systemData.targets || [];
		const targets = existingTargets.filter((id) => id !== targetId);

		return this.update({
			system: { targets, ...this.#movementOfferChanges({ targets }) },
		} as Record<string, unknown>) as Promise<ChatMessage | undefined>;
	}

	/** ------------------------------------------------------ */
	/**              Incoming Attack Reactions                 */
	/** ------------------------------------------------------ */

	/**
	 * Validate a pending incoming-attack reaction entry. Eligibility was
	 * snapshotted at card creation; this is a light revalidation only: the
	 * entry must be unused and of the expected kind, the requesting user must
	 * be a GM or own the reacting actor, and a rule-granted entry's rule must
	 * still exist and be enabled.
	 *
	 * `viaSocket` marks a player-relayed request, whose `requestingUserId` is
	 * client-supplied and therefore unauthenticated over the base socket. A
	 * genuine GM always executes on their own client (the direct path), so a
	 * relayed request that claims GM identity is a spoof and is rejected — this
	 * keeps a player from escalating past the ownership check by borrowing a
	 * GM's id.
	 */
	#validateIncomingReaction(
		entryId: string,
		kind: IncomingReactionEntry['kind'],
		requestingUserId: string,
		viaSocket: boolean,
	): IncomingReactionEntry | null {
		const entry = this.#incomingReactionEntries().find((e) => e.id === entryId);
		if (!entry || entry.used || entry.kind !== kind) return null;

		if (!mayActFor(entry.actorUuid, { userId: requestingUserId, viaSocket })) return null;

		if (entry.source === 'rule' && entry.itemUuid && !runningRule(entry.itemUuid, entry.ruleId)) {
			return null;
		}

		return entry;
	}

	#incomingReactionEntries(): IncomingReactionEntry[] {
		return (
			(this.system as unknown as { incomingReactions?: IncomingReactionEntry[] })
				.incomingReactions ?? []
		);
	}

	/**
	 * Read the card's current offers and mark the matching ones used. Read here
	 * rather than reused from validation time so the array written back is the
	 * one on the card now, not the one from before this resolver's awaits.
	 */
	#markIncomingReactionsUsed(
		predicate: (entry: IncomingReactionEntry) => boolean,
		patch: Partial<IncomingReactionEntry> = {},
	): IncomingReactionEntry[] {
		return this.#incomingReactionEntries().map((e) =>
			predicate(e) ? { ...e, used: true, ...patch } : e,
		);
	}

	/** Whether using the entry would spend again from a charge pool this attack spent from. */
	spendsPoolAgain(entry: IncomingReactionEntry): boolean {
		const flags = (this.flags as Record<string, { chargeConsumption?: unknown } | undefined>)?.[
			SYSTEM_ID
		];
		return spendsPoolAgain(entry, {
			consumption: flags?.chargeConsumption,
			entries: this.#incomingReactionEntries(),
		});
	}

	/** How this card's attack is delivered. */
	#attackDelivery(): AttackDelivery {
		return deliveryOfCard(
			this.system as unknown as ActivationCardSystemData,
			(this.constructor as typeof ChatMessage).getSpeakerActor(this.speaker),
		);
	}

	/**
	 * Put a dice-pool spend onto this card: consume the picked faces, evaluate
	 * the consumer's effect formula against them, and add the result to the
	 * damage the GM will apply, either folded into the attack's own roll or as
	 * its own typed packet (see `#buildSpendDamagePatch`).
	 *
	 * Executes on the primary GM's client, like the other reaction resolvers,
	 * because a chat message is updatable only by its author or a GM (owning the
	 * acting actor does not imply either). That gives one writing client;
	 * `queueReactionWrite` is what keeps a concurrent reaction on the same card
	 * from clobbering `incomingReactions` on it.
	 *
	 * A spend with no damage type of its own is added to the existing roll rather
	 * than posted as a second one, which keeps the target's armor, resistances
	 * and flat reductions from being applied a second time against the same
	 * attack. A typed spend cannot share that roll and pays that cost knowingly.
	 *
	 * The bonus lands before the GM applies damage. Nothing enforces that
	 * ordering — a spend confirmed after Apply Damage raises the card's total
	 * without touching HP already removed — because the card keeps no
	 * applied-damage record to reconcile against.
	 */
	async resolveSpendPoolForDamageOffer(
		entryId: string,
		requestingUserId: string,
		selection: PoolSpendSelection,
		viaSocket = false,
	): Promise<void> {
		if (!game.user?.isGM) return;
		if (!this.isActivationCard()) return;
		if (!selection?.faceIndices?.length) return;

		await this.#queueSpendOffer(entryId, () =>
			this.#applySpendPoolForDamageOffer(entryId, requestingUserId, selection, viaSocket),
		);
	}

	async #applySpendPoolForDamageOffer(
		entryId: string,
		requestingUserId: string,
		selection: PoolSpendSelection,
		viaSocket: boolean,
	): Promise<void> {
		const { entry, reject } = this.#spendOfferEntry(entryId, requestingUserId, viaSocket);
		if (!entry) return reject('NIMBLE.chat.incomingReactions.useFailed');

		const actor = fromUuidSync(entry.actorUuid as `Actor.${string}`) as Actor.Implementation | null;
		if (!actor) return reject('NIMBLE.chat.incomingReactions.poolSpendUnavailable');

		const pool = getDicePools(actor).find((p) => p.id === selection.poolId);
		if (!pool) return reject('NIMBLE.chat.incomingReactions.poolSpendUnavailable');

		// Re-resolve the consumer from the live rule rather than trusting the
		// snapshot: this picks up `modifyConsumer` rules that extend the formula,
		// and confirms the rule still targets this pool. Rule ids are only unique
		// within an item, so the owning item has to match too.
		const sourceItem = entry.itemUuid
			? (fromUuidSync(entry.itemUuid as `Item.${string}`) as Item.Implementation | null)
			: null;
		const consumer = getDicePoolConsumers(actor, pool, { includeCardOffers: true }).find(
			(candidate) =>
				candidate.ruleId === entry.ruleId &&
				(!sourceItem || candidate.itemId === String(sourceItem.id)),
		);
		if (!consumer?.effectFormula)
			return reject('NIMBLE.chat.incomingReactions.poolSpendUnavailable');

		// The caller has already gated on `isActivationCard()`; that narrowing does
		// not survive the hop into this method.
		const systemData = this.system as unknown as ActivationCardSystemData;

		// Re-derive every gate from the live rule and this card, never from the
		// stamped entry. A crafted socket payload can replay an offer the sheet
		// would have suppressed, and the card's own outcome can change after the
		// offer was stamped: a forced reroll turns a crit into an ordinary hit
		// while a `criticalHit` offer is still sitting on it.
		const stillOffered =
			Boolean(consumer.cardOffer) &&
			consumer.effectType === 'generic' &&
			consumer.selectionOutcome === 'consume' &&
			rerollTriggerMatches(consumer.cardOffer ?? undefined, systemData) &&
			matchesAttackDelivery(consumer.bonusOnAttackDelivery, this.#attackDelivery());
		if (!stillOffered) return reject('NIMBLE.chat.incomingReactions.poolSpendNoLongerOffered');

		const picked = resolvePoolSpendSelection(pool.faces, selection);
		if (!picked) return reject('NIMBLE.chat.incomingReactions.poolSpendStale');

		await this.#landSpendForDamage(entry, reject, {
			actor,
			formula: substituteSpendFormula(
				consumer.effectFormula,
				picked.spentFaces.length,
				picked.spentFaces.reduce((sum, face) => sum + face, 0),
			),
			patch: (bonusDamage) =>
				this.#buildSpendDamagePatch(systemData, consumer, bonusDamage, entry.itemUuid ?? ''),
			// Charge the pool only if it actually accepted the write, otherwise the
			// card would gain damage the player never paid for.
			charge: () => setPoolFaces(actor, pool.id, picked.remainingFaces),
			poolLabel: pool.label,
			usedFaces: () => picked.spentFaces,
		});
	}

	/** Spend charges of a charge pool from a button on this card. See `CardChargeSpend`. */
	async resolveSpendChargeForDamageOffer(
		entryId: string,
		requestingUserId: string,
		viaSocket = false,
	): Promise<void> {
		await this.cardChargeSpend.resolve(entryId, requestingUserId, viaSocket);
	}

	/**
	 * Run a spend from the card once at a time per entry, and after any other
	 * reaction write on this card (see `queueReactionWrite`).
	 */
	async #queueSpendOffer(entryId: string, apply: () => Promise<void>): Promise<void> {
		const lockKey = `${this.id}:${entryId}`;
		if (inFlightSpendOffers.has(lockKey)) return;
		inFlightSpendOffers.add(lockKey);

		try {
			await queueReactionWrite(this.id ?? '', apply);
		} finally {
			inFlightSpendOffers.delete(lockKey);
		}
	}

	/** The spend entry the request names, if it still stands, and how to refuse the request. */
	#spendOfferEntry(
		entryId: string,
		requestingUserId: string,
		viaSocket: boolean,
	): { entry: IncomingReactionEntry | null; reject: (reasonKey: string) => void } {
		// Every refusal reports back to whoever asked. The executor runs on the
		// GM's client, so a bare `return` would leave the spending player
		// watching their button come back unexplained when its hold lapses.
		const reject = (reasonKey: string) =>
			rejectCardRequest({
				messageId: this.id ?? '',
				entryId,
				userId: requestingUserId,
				reasonKey,
			});
		const entry = this.#validateIncomingReaction(
			entryId,
			'spendPoolForDamage',
			requestingUserId,
			viaSocket,
		);
		return { entry, reject };
	}

	/**
	 * The last steps of a spend from the card, after its gates pass: roll the
	 * spend's damage, build the card change, charge the pool, then write the
	 * damage and mark the entry used. Charges only once the change is known to
	 * be possible. Resolves whether the spend landed.
	 */
	async #landSpendForDamage(
		entry: IncomingReactionEntry,
		reject: (reasonKey: string) => void,
		spend: SpendForDamage,
	): Promise<boolean> {
		const roll = new Roll(
			spend.formula,
			(spend.actor as unknown as { getRollData: () => Record<string, unknown> }).getRollData(),
		);
		await roll.evaluate({ allowInteractive: false } as Parameters<Roll['evaluate']>[0]);

		const bonusDamage = Math.floor(Number(roll.total ?? 0));
		if (!Number.isFinite(bonusDamage) || bonusDamage <= 0) {
			reject('NIMBLE.chat.incomingReactions.useFailed');
			return false;
		}

		const patched = await spend.patch(bonusDamage);
		if (!patched) {
			reject('NIMBLE.chat.incomingReactions.useFailed');
			return false;
		}

		if (!(await spend.charge())) {
			reject('NIMBLE.chat.incomingReactions.useFailed');
			return false;
		}

		await this.update({
			rolls: patched.rolls,
			system: {
				activation: patched.activation,
				incomingReactions: this.#markIncomingReactionsUsed((e) => e.id === entry.id, {
					usedAmount: bonusDamage,
					usedPoolLabel: spend.poolLabel,
					usedFaces: spend.usedFaces(roll),
				}),
			},
		} as Record<string, unknown>);
		return true;
	}

	/**
	 * Put a confirmed card-side spend onto the card, one of two ways.
	 *
	 * A blank `damageType` means the bonus deals whatever the attack deals, so
	 * it folds into the attack's own damage roll: one Apply Damage click, and
	 * armor, resistance and flat reduction resolve once.
	 *
	 * A set `damageType` cannot fold, because a damage node carries exactly one
	 * type, so the bonus becomes its own damage packet. The trade is that the
	 * target's flat reduction and resistance then resolve against each packet
	 * separately; that is the answer the engine already gives wherever damage
	 * arrives as more than one node.
	 *
	 * Returns null when the spend cannot land: the card carries no damage roll to
	 * attach to, or the consumer names a damage type the system does not know.
	 * Either way the caller aborts before charging the player for the spend.
	 */
	async #buildSpendDamagePatch(
		systemData: ActivationCardSystemData,
		consumer: DicePoolConsumer,
		bonusDamage: number,
		sourceUuid: string,
	): Promise<{ activation: Record<string, unknown>; rolls: string[] } | null> {
		const activation = (systemData.activation ?? { effects: [] }) as Record<string, unknown>;
		const rollsSource = ((this._source as { rolls?: string[] }).rolls ?? []) as string[];
		const damageType = consumer.damageType ?? '';

		if (damageType.length < 1) {
			return foldBonusIntoPrimaryDamage(activation, rollsSource, bonusDamage, consumer.itemName);
		}

		// An unrecognised type would land on a DamageNode and flow into
		// resistance and immunity matching and the rendered label, so world data
		// the system cannot interpret aborts rather than quietly falling back to
		// the attack's own type.
		if (!Object.hasOwn(CONFIG.NIMBLE.damageTypes, damageType)) {
			ui.notifications?.warn(
				localize('NIMBLE.chat.incomingReactions.poolSpendUnknownDamageType', {
					damageType,
				}),
			);
			return null;
		}

		// A plain Roll, never a DamageRoll: both the reroll resolvers and
		// `foldBonusIntoPrimaryDamage` find their target by `class === 'DamageRoll'`,
		// and this packet is neither of their business.
		const bonusRoll = new Roll(String(bonusDamage));
		await bonusRoll.evaluate({ allowInteractive: false } as Parameters<Roll['evaluate']>[0]);

		return appendTypedBonusDamage(
			activation,
			rollsSource,
			bonusRoll.toJSON() as unknown as Record<string, unknown>,
			{
				damageType,
				flavor: consumer.itemName,
				isCritical: systemData.isCritical === true,
				sourceUuid,
			},
		);
	}

	/**
	 * Swap the attack's target for the reacting protector (Interpose-style
	 * redirect). Damage, armor, and reductions resolve against the new target
	 * when the GM applies damage; token movement stays manual. Executes on the
	 * primary GM's client.
	 */
	async resolveRedirectReaction(
		entryId: string,
		requestingUserId: string,
		viaSocket = false,
	): Promise<void> {
		if (!game.user?.isGM) return;
		if (!this.isActivationCard()) return;

		return queueReactionWrite(this.id ?? '', () =>
			this.#applyRedirectReaction(entryId, requestingUserId, viaSocket),
		);
	}

	async #applyRedirectReaction(
		entryId: string,
		requestingUserId: string,
		viaSocket: boolean,
	): Promise<void> {
		const entry = this.#validateIncomingReaction(
			entryId,
			'redirectToSelf',
			requestingUserId,
			viaSocket,
		);
		if (!entry) return;
		if (!entry.tokenUuid) return;

		// The caller has already gated on `isActivationCard()`; that narrowing does
		// not survive the hop into this method.
		const systemData = this.system as unknown as ActivationCardSystemData;
		// The protector takes the place of the protected target, also as the first target.
		const protectorToken = entry.tokenUuid;
		const before = systemData.targets || [];
		const targets = before.filter((t) => t !== protectorToken);
		const place = targets.indexOf(entry.targetTokenUuid ?? '');
		if (place >= 0) targets[place] = protectorToken;
		else targets.push(protectorToken);

		// The ally is no longer the target, so every other offer tied to them is
		// stale. Their reroll offers are used; the other Interposes go, so a used
		// Interpose always names the hero who took it.
		const updatedEntries = this.#markIncomingReactionsUsed(
			(e) => e.id === entry.id || e.targetTokenUuid === entry.targetTokenUuid,
		).filter(
			(e) =>
				e.id === entry.id ||
				e.kind !== 'redirectToSelf' ||
				e.targetTokenUuid !== entry.targetTokenUuid,
		);

		await this.update({
			system: {
				targets,
				// The protector is the new target, with its own target-side rows.
				incomingReactions: this.isMinionGroupAttackCard()
					? updatedEntries
					: this.cardRerolls.withInterposeEntries(targets, entry.tokenUuid, updatedEntries),
				...this.#movementOfferChanges({ targets }),
			},
		} as Record<string, unknown>);

		const tokenDoc = fromUuidSync(entry.tokenUuid) as TokenDocument | null;
		const protector = (tokenDoc?.actor ??
			fromUuidSync(entry.actorUuid)) as Actor.Implementation | null;
		if (!protector) return;
		// The protector is the new target of the attack (Core 516). Queued behind this write.
		void this.cardDamageBack.afterAttack([{ actor: protector as never, token: tokenDoc as never }]);

		const protectedName =
			(fromUuidSync(entry.targetTokenUuid ?? '', { strict: false }) as { name?: string } | null)
				?.name ?? '';
		const interposeOffers = collectInterposeOffers(protector as never);
		const isPublic = (this.whisper ?? []).length < 1;
		const hosted =
			isPublic &&
			(await addCardEvents(this, [
				{
					id: `interpose.${entry.id}`,
					kind: 'interpose',
					...(protector.img ? { img: protector.img } : { icon: 'fa-solid fa-people-arrows' }),
					text: {
						key: protectedName
							? 'NIMBLE.chat.events.interpose.text'
							: 'NIMBLE.chat.events.interpose.textNoTarget',
						data: { name: protector.name ?? '', target: protectedName },
					},
					cause: { key: 'NIMBLE.chat.events.interpose.cause' },
					at: Date.now(),
				},
			]));
		const cardOffers = (this.system as { grantedActionOffers?: unknown }).grantedActionOffers;
		if (hosted && interposeOffers.length > 0 && Array.isArray(cardOffers)) {
			await this.update({
				system: { grantedActionOffers: [...cardOffers, ...interposeOffers] },
			} as Record<string, unknown>);
			await spendLineCharges(interposeOffers);
			return;
		}
		if (hosted && interposeOffers.length < 1) return;

		await ChatMessage.create({
			author: game.user?.id,
			speaker: ChatMessage.getSpeaker({ actor: protector }),
			type: 'reaction',
			system: {
				actorName: protector.name,
				actorType: protector.type,
				image: protector.img,
				permissions: protector.permission,
				rollMode: 0,
				reactionType: 'interpose',
				targets: entry.targetTokenUuid ? [entry.targetTokenUuid] : [],
				grantedActionOffers: interposeOffers,
			},
		} as unknown as ChatMessage.CreateData);
		await spendLineCharges(interposeOffers);
	}
}

export { NimbleChatMessage };
