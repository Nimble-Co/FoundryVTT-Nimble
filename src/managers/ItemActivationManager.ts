import { isMonsterActorType } from '#documents/actor/monsterActorTypes.js';
import type {
	ActorTransformCreatureAnswers,
	ActorTransformFeatureAnswers,
	ActorTransformQuestion,
} from '#types/actorTransformation.d.ts';
import type { AttackHeldPlan } from '#types/attackHeldPlan.d.ts';
import type { OfferBonus } from '#types/attackOutcome.d.ts';
import type { FreeUseCause, FreeUseHost, FreeUseOf } from '#types/cardEvent.d.ts';
import type { ConditionalDamage } from '#types/conditionalDamage.d.ts';
import type { ConditionRollMode } from '#types/conditionRollMode.d.ts';
import type { DamagePart } from '#types/damagePart.d.ts';
import type { DualWieldChoice, DualWieldKeep } from '#types/dualWield.d.ts';
import type { EffectNode, OptionPool, PoolNode } from '#types/effectTree.js';
import type { HeldChange } from '#types/heldChange.d.ts';
import type { ActiveMaxDamage, MaxDamageChoice } from '#types/maxDamage.d.ts';
import type { OtherCreature } from '#types/otherCreature.d.ts';
import type { ResourceCost } from '#types/resourceCost.d.ts';
import type { CastTierOptions, ResolvedSpellCost, SpellLike } from '#types/spellCost.d.ts';
import type { UpcastResult } from '#types/spellScaling.js';
import type {
	ActionCostChange,
	ChosenUseOption,
	PoolUse,
	UseOptionGroup,
} from '#types/useOption.d.ts';
import { adjustPool } from '#utils/chargePool/chargePoolRecover.js';
import { chargePoolById, getPools } from '#utils/chargePool/chargePoolSync.js';
import {
	findConflictingVariablePools,
	findUnofferableVariableSpends,
	getChargeConsumers,
	itemOffersFreeUse,
} from '#utils/chargePool/helpers.js';
import { rulePoolState } from '#utils/chargePool/ruleChargeGate.js';
import { spendChosenCharges } from '#utils/chargePool/spendChosenCharges.js';
import type { CharacterActorLike, RuleBackedItem } from '#utils/chargePool/types.js';
import type { ActivationEvents } from '#utils/chat/activationEvents.js';
import { type FreeUseReason, freeUseReasonText } from '#utils/chat/freeUseReason.js';
import type { OfferCheck } from '#utils/companions/offerSkillCheck.js';
import type { RaisedFace } from '#utils/dicePool/types.js';
import { type ActiveSummon, activeSummonsOf } from '#utils/summons/activeSummons.js';
import { summonNeedOf } from '#utils/summons/summonNeeds.js';
import { DamageRoll } from '../dice/DamageRoll.js';
import type { NimbleRoll } from '../dice/NimbleRoll.js';
import ItemActivationConfigDialog from '../documents/dialogs/ItemActivationConfigDialog.svelte.js';
import SpellUpcastDialog from '../documents/dialogs/SpellUpcastDialog.svelte.js';
import { Predicate, type RawPredicate } from '../etc/Predicate.js';
import { isResourceSpendingAutomationEnabled } from '../settings/automationSettings.js';
import { isDebugModeEnabled } from '../settings/index.js';
import { keyPressStore } from '../stores/keyPressStore.js';
import {
	type EffectChoice,
	keepChosenEffect,
	rootEffectChoices,
} from '../utils/activation/effectChoices.js';
import { buildTargetDomain } from '../utils/actor/conditionalBonuses.js';
import { openActorTransformCreatureWindow } from '../utils/actorTransformation/openActorTransformCreatureWindow.js';
import {
	refuseUnusable,
	type UsedItemOrStrike,
} from '../utils/actorTransformation/refuseUnusable.js';
import { spendRuleChargeWithReceipt } from '../utils/cost/costLedger.js';
import {
	hasResourceCostRules,
	refuseResourceCosts,
	resourceCostRollData,
	resourceCostsOfUse,
	settleResourceCosts,
} from '../utils/cost/itemResourceCosts.js';
import type { UseReceipt } from '../utils/cost/useReceipt.js';
import {
	type AttackDelivery,
	attackSourceOf,
	deliveryOfAttack,
} from '../utils/damage/attackDelivery.js';
import {
	type AttackOrigin,
	attackOriginName,
	attackOriginOf,
} from '../utils/damage/attackOrigin.js';
import {
	getDamageBonusFormulas,
	getDamageBonusParts,
	getDamageBonusTotal,
	hasUnarmedProficiency,
	hasWeaponProficiency,
} from '../utils/damage/attackUtils.js';
import {
	type AttackOutcomeCharge,
	attackOutcomeChargesToSpend,
	collectAttackOutcome,
} from '../utils/damage/collectAttackOutcome.js';
import { collectCritDice, spendCritDiceUses } from '../utils/damage/collectCritDice.js';
import { collectOfferBonuses } from '../utils/damage/collectOfferBonuses.js';
import {
	collectPrimaryDieBonuses,
	type PrimaryDieBonusRecord,
} from '../utils/damage/collectPrimaryDieBonuses.js';
import { damageMultiplierOf } from '../utils/damage/damageMultiplier.js';
import { divideDice } from '../utils/damage/divideDice.js';
import { markDualWieldUse } from '../utils/damage/dualWield.js';
import type { DiceShare } from '../utils/damage/evenDiceShares.js';
import { throwsNoDice, withDiceCountsWorkedOut } from '../utils/damage/firstDiceOf.js';
import { DEFAULT_MISS_THRESHOLD } from '../utils/damage/missThreshold.js';
import { normalizeDamageRollFormula } from '../utils/damage/normalizeDamageRollFormula.js';
import { UNARMED_STRIKE } from '../utils/damage/unarmedStrikeId.js';
import {
	attackDistanceWith,
	halfRangeOf,
	useWeaponDamage,
	type WeaponOption,
	weaponAttackOf,
	weaponOptionsFor,
} from '../utils/damage/weaponAttack.js';
import {
	emitDicePoolChanged,
	maximizePoolDie,
	rollDieIntoPool,
	rollPoolFresh,
	setPoolFaces,
} from '../utils/dicePool/dicePoolRefill.js';
import { dicePoolById } from '../utils/dicePool/dicePoolSync.js';
import { poolRollEvent } from '../utils/dicePool/poolEvents.js';
import { userItemName } from '../utils/documents/userItemName.js';
import { attackHeldPlanOf } from '../utils/heldChange/attackHeldPlan.js';
import {
	firstTargetActor,
	isAttackRoll,
	spendHeldChanges,
} from '../utils/heldChange/heldChange.js';
import { heldChosenOf, keptAmountOfRoll } from '../utils/heldChange/heldChoice.js';
import {
	applyPostRollIncomingBehavior,
	computeIncomingAttackPlan,
	type IncomingAttackPlan,
} from '../utils/incomingReactions/incomingAttackModifiers.js';
import type { IncomingReactionEntry } from '../utils/incomingReactions/incomingReactionEntry.js';
import type { OfferingActor } from '../utils/incomingReactions/poolSpendCardOffers.js';
import localize from '../utils/localize.js';
import type { RerollHistory } from '../utils/reroll/rerollStep.js';
import { statsInFormula } from '../utils/reroll/rollStat.js';
import { withConditionSources } from '../utils/rolls/appliedConditionRollModes.js';
import { conditionDelivery } from '../utils/rolls/attackConditionLines.js';
import {
	type AttackRollModeTotal,
	attackRollModeOf,
	rollModeWith,
} from '../utils/rolls/attackRollMode.js';
import { conditionRollModes } from '../utils/rolls/conditionRollModes.js';
import { checkFormulaReferences } from '../utils/rolls/formulaReferences.js';
import { freeAttackNote } from '../utils/rolls/freeAttackNote.js';
import { fixSaveDCs } from '../utils/rolls/saveNodeDC.js';
import {
	applySummonScaling,
	applyUpcastDeltas,
	UpcastError,
	type UpcastErrorCode,
} from '../utils/spell/applyUpcastDeltas.js';
import type { CasterTarget } from '../utils/spell/casterTarget.js';
import { computeUpcastBounds } from '../utils/spell/computeUpcastBounds.js';
import {
	exceedsUnlockedSpellTier,
	grantPaidTier,
	highestCastTier,
	resolveEffectiveCastTier,
	resolvePinnedCastTier,
	resolveSpellCost,
	synthesizePinnedUpcast,
	withGrantManaCostChange,
} from '../utils/spell/spellCost.js';
import { spellManaCostChange } from '../utils/spell/spellManaCostChange.js';
import {
	type ChosenUseOptions,
	chosenCastCostChange,
	noChosenUseOptions,
} from '../utils/spell/spellUseOptions.js';
import { soleTarget } from '../utils/tokens/soleTarget.js';
import { flattenEffectsTree } from '../utils/treeManipulation/flattenEffectsTree.js';
import { reconstructEffectsTree } from '../utils/treeManipulation/reconstructEffectsTree.js';
import { withoutTempHp } from '../utils/treeManipulation/withoutTempHp.js';
import { withWeaponEffects } from '../utils/treeManipulation/withWeaponEffects.js';
import { withRequiredSpend } from '../utils/useOption/onlyCostOfGrant.js';
import { answerActorTransformQuestions } from './itemActivation/answerActorTransformQuestions.js';
import { rollConditionalDamage } from './itemActivation/conditionalDamage.js';
import { type DiceDivision, diceDivisionOf, diceSharesOf } from './itemActivation/diceDivision.js';
import { activatedWeaponRollMode, rollOtherWeapon } from './itemActivation/dualWieldAttack.js';
import {
	grantCannotMiss,
	grantCrit,
	keptAmountRollOptions,
	removeDisadvantage,
} from './itemActivation/keptAmountActivation.js';
import {
	applyMaxDamageToRollOptions,
	noDiceThrown,
	prepareHealingAtMax,
	resolveMaxDamage,
	spendMaxDamageCharge,
} from './itemActivation/maxDamageActivation.js';
import {
	addOfferBonuses,
	markOfferOnRollOptions,
	rollTypedOfferDamage,
} from './itemActivation/offerBonus.js';
import {
	addPickRiders,
	settleUseOptions,
	spellCostWithOptions,
	useOptionGroupsOfItem,
} from './itemActivation/useOptionActivation.js';

// Dependencies are grouped to allow tests to override them without relying on module mocking.
const dependencies = {
	DamageRoll,
	reconstructEffectsTree,
	ItemActivationConfigDialog,
	SpellUpcastDialog,
	openActorTransformCreatureWindow,
};

export const testDependencies = dependencies;

/**
 * The token of a token document uuid. A token on a scene that the user does not view has no
 * placeable: then its document and actor stand in for it, which is all a use reads of a target.
 */
function tokenOfUuid(uuid: string): Token.Implementation | null {
	const document = fromUuidSync(uuid as never, { strict: false }) as {
		id?: string | null;
		name?: string | null;
		actor?: unknown;
		object?: Token.Implementation | null;
	} | null;
	if (!document) return null;
	if (document.object) return document.object;
	const { id, name, actor } = document;
	return { id, name, actor, document } as unknown as Token.Implementation;
}

/** What `choose` settles and the rolls need. */
interface Choices {
	dialogData: ItemActivationManager.DialogData;
	/** Read before the weapon pick and the divided dice change the attack. */
	targetDomain: Set<string> | undefined;
	/** The targets of the rolls. A new target after this does not change them. */
	targets: Token.Implementation[];
	firstTarget: ReturnType<typeof firstTargetActor>;
}

/**
 * Manages the activation of items (weapons, spells, abilities) including roll generation.
 *
 * ItemActivationManager orchestrates the complete item activation flow:
 * - Displaying configuration dialogs for roll options
 * - Handling spell upcasting and scaling
 * - Creating DamageRoll instances for damage effects
 * - Creating standard Roll instances for healing effects
 * - Processing effect trees and storing roll results
 *
 * The manager supports both interactive activation (with dialogs) and fast-forward
 * activation (skipping dialogs with predetermined options).
 *
 * @example
 * ```typescript
 * const manager = new ItemActivationManager(item, { fastForward: false });
 * const chosen = await manager.choose();
 * if (!chosen) return;
 * const { rolls, activation } = await manager.getData();
 * // The rolls go on the card; `chosen` has the targets, the costs and the other choices.
 * ```
 */
class ItemActivationManager {
	#item: NimbleBaseItem;

	/** The cast the player saw when the window opened, even if it is later replaced. */
	readonly summon?: ActiveSummon;

	get optionPool(): OptionPool | undefined {
		if (!this.#activation?.chooseOne || this.#free?.of.includes('uses')) return undefined;
		const picked = this.#choices?.dialogData.effectChoice ?? this.#options.effectChoice;
		const roots = ((this.#activation.effects ?? []) as EffectNode[]).filter(
			(node) => !node.parentNode,
		);
		return (roots.length === 1 ? roots[0] : roots.find((node) => node.id === picked))?.usePool;
	}

	#options: ItemActivationManager.ActivationOptions;

	/** The choices of this use, from `choose` until `getData` rolls with them. */
	#choices: Choices | null = null;

	/** The activation data from the item, potentially modified by upcasting. */
	#activation: any;

	/** Result of spell upcasting, if applicable. */
	#upcast: UpcastResult | null = null;

	/**
	 * The tier the spell is forced to resolve at when the actor's class
	 * declares that its spells always cast at the highest unlocked tier.
	 * Resolved here rather than in the dialog so the macro and skip-dialog
	 * paths get the same tier.
	 */
	#pinnedCastTier: number | null = null;

	/**
	 * The resolved cost of this cast, for spells. Set before the dialog from
	 * the pinned tier when one lifts the spell, else from the spell's own tier,
	 * then re-resolved against the tier actually cast once an upcast has been
	 * applied.
	 */
	#spellCost: ResolvedSpellCost | null = null;

	/**
	 * The change to the mana a tiered cast costs: Spell Mana Cost rules, and the cast tier taken
	 * off by a use free of mana, so its upcast costs only the mana above that tier.
	 */
	#manaCostChange = 0;

	/** The tick for dual wielding was used on this activation. */
	#dualWield = false;

	/** The keep between two weapons, and its entry, for the chat card. */
	#dualWieldKeep: DualWieldKeep | null = null;

	/** The player ticked 1 less mana: the cast invokes Chaos. */
	#invokesChaos = false;

	/** The player ticked a use with no charge: a consumer that allows it spends nothing. */
	#freeUse = false;

	/** What this use spends or sacrifices through Spend or Sacrifice rules, checked before the dialog. */
	#resourceCosts: ResourceCost[] = [];

	/** The Spell or Attack Options the dialog offers for this use. */
	#useOptionGroups: UseOptionGroup[] = [];

	/** What the options the player turned on cost and change. */
	#chosenOptions: ChosenUseOptions = noChosenUseOptions();

	/** The mana the cast spends on the spell, after free casts, less mana and mana cuts. */
	get #castManaSpent(): number {
		const tier = (this.#item.system as { tier?: number }).tier ?? 0;
		const cost = this.#spellCost;
		return this.#item.type === 'spell' && tier > 0 && cost?.type === 'mana' ? cost.amount : 0;
	}

	/** A use that a rule gives for free, and what it is free of. It is free of actions unless `spendsAction`. */
	get #free(): ItemActivationManager.FreeUse | null {
		const free = this.#options.free;
		if (!free) return null;
		return {
			of: free.spendsAction
				? free.of.filter((each) => each !== 'action')
				: [...new Set<ItemActivationManager.FreeOf>(['action', ...free.of])],
			reason: free.reason,
			...(free.host ? { host: free.host } : {}),
			...(free.lineId ? { lineId: free.lineId } : {}),
			...(free.upcast ? { upcast: true } : {}),
			...(free.spendsAction ? { spendsAction: true } : {}),
			...(free.reaction ? { reaction: true } : {}),
			...(free.actionCost !== undefined ? { actionCost: free.actionCost } : {}),
			...(free.aimed ? { aimed: true } : {}),
			...(free.chargePool ? { chargePool: free.chargePool } : {}),
			...(free.noTempHp ? { noTempHp: true } : {}),
			...(free.highestTier !== undefined ? { highestTier: free.highestTier } : {}),
			...(free.rollMode !== undefined ? { rollMode: free.rollMode } : {}),
			...(free.causedBy?.length ? { causedBy: [...free.causedBy] } : {}),
			...(free.sparesForm ? { sparesForm: free.sparesForm } : {}),
			...(free.targets?.length ? { targets: [...free.targets] } : {}),
			...(free.damageMultiplier ? { damageMultiplier: free.damageMultiplier } : {}),
		};
	}

	/**
	 * The tokens this use targets. A free use starts from a trigger, not from the user's aim, so it
	 * has none, unless the user aimed it; its card can still get targets.
	 */
	get #targets(): Token.Implementation[] {
		const named = this.#free?.targets;
		if (named?.length) return named.flatMap((uuid) => tokenOfUuid(uuid) ?? []);
		if (this.#free && !this.#free.aimed) return [];
		const targets = Array.from(game.user?.targets ?? []) as Token.Implementation[];
		const divided = this.#diceShares;
		if (!divided) return targets;
		return targets.filter((token) =>
			divided.some((share) => share.targetUuid === token.document.uuid),
		);
	}

	/** The dice of the attack that the player can divide among its targets, or null. */
	#diceDivision: DiceDivision | null = null;

	/** How the dice of the attack are divided: the targets with dice, in order. */
	#diceShares: DiceShare[] | null = null;

	/** The attack's dice divided among the targets, before the roll. */
	#divideDice(dialogData: ItemActivationManager.DialogData): void {
		if (!this.#diceDivision) return;
		const shares = diceSharesOf(this.#diceDivision, dialogData.diceShares);
		this.#diceShares = shares;
		if (shares.length < 2) return;
		const divided = divideDice(this.#activation.effects ?? [], shares, dialogData.rollFormula);
		this.#activation.effects = divided.effects;
		if (divided.rollFormula !== undefined) dialogData.rollFormula = divided.rollFormula;
	}

	/** Interactive incoming-attack reactions to stamp onto the chat card. */
	#appliedIncomingReactions: IncomingReactionEntry[] = [];

	/** What an automatic reroll left for the chat card. */
	#rerollHistory: RerollHistory | null = null;

	/** The Primary Die Bonus rules that added to the attack roll, for the chat card. */
	#primaryDieBonuses: PrimaryDieBonusRecord[] = [];

	#deferredPoolNodes: PoolNode[] = [];

	/** The Max Damage rule the player ticked, and the choice that came with it. */
	#maxDamage: ActiveMaxDamage | null = null;

	/** The weapon choice of an ability that attacks with a weapon. */
	#chosenWeapon: WeaponOption | null = null;

	/** The weapons an ability that attacks with a weapon can use. */
	#weaponOptions: WeaponOption[] = [];

	/** False, with a warning, when the ability attacks with a weapon and no weapon fits. */
	#hasFittingWeapon(): boolean {
		const attack = weaponAttackOf(this.#item);
		if (!attack) return true;
		this.#weaponOptions = weaponOptionsFor(this.#actor, attack);
		if (this.#weaponOptions.length > 0) return true;
		const [unusable] = weaponOptionsFor(this.#actor, attack, { includeUnusable: true });
		if (unusable && refuseUnusable(this.#actor, this.#itemOrStrikeAt(unusable.uuid))) return false;
		ui.notifications?.warn(
			localize('NIMBLE.rollWindow.noWeaponFor', { item: userItemName(this.#item) }),
		);
		return false;
	}

	/** The weapon the player chose, else the first fitting one (equipped first). */
	#pickWeapon(dialogData: ItemActivationManager.DialogData): void {
		const weapons = this.#weaponOptions;
		this.#chosenWeapon =
			weapons.find((each) => each.uuid === dialogData.weaponUuid) ?? weapons[0] ?? null;
	}

	/**
	 * An ability that attacks with a weapon rolls that weapon's damage, and the
	 * attack has its reach or range and its kind of damage.
	 */
	#applyChosenWeapon(): void {
		const weapon = this.#chosenWeapon;
		if (!weapon) return;
		const item =
			weapon.uuid === UNARMED_STRIKE
				? null
				: (fromUuidSync(weapon.uuid as never) as NimbleBaseItem | null);
		this.#weapon = item;
		const distance = attackDistanceWith(weapon, halfRangeOf(this.#item));
		this.#activation.targets = {
			...this.#activation.targets,
			attackType: weapon.attackType,
			...(distance === undefined ? {} : { distance }),
		};
		useWeaponDamage(this.#activation.effects ?? [], weapon);
		const weaponEffects = (item?.system as { activation?: { effects?: unknown[] } } | undefined)
			?.activation?.effects;
		if (weaponEffects?.length) {
			this.#activation.effects = withWeaponEffects(this.#activation.effects ?? [], weaponEffects);
		}
	}

	/** The weapon the ability attacks with, for what a weapon decides of the roll. */
	#weapon: NimbleBaseItem | null = null;

	/** The identifiers of the items this attack is made with: the item, and the weapon it attacks with. */
	#attackItemIdentifiers(): string[] {
		return [this.#item.identifier, ...(this.#weapon ? [this.#weapon.identifier] : [])];
	}

	/** The uuid of the weapon an ability attacks with, or the Unarmed Strike choice. */
	get #weaponUuid(): string | null {
		return this.#chosenWeapon?.uuid ?? null;
	}

	/**
	 * What this use uses besides its item: the chosen weapon or Unarmed Strike, a dual wield's other
	 * weapon, and the items of the chosen Spell or Attack Options.
	 */
	get #alsoUsed(): UsedItemOrStrike[] {
		const chosen = new Set(this.#choices?.dialogData.useOptions?.map((option) => option.key));
		const optionItems = this.#useOptionGroups
			.flatMap((group) => group.options)
			.filter((option) => chosen.has(option.key))
			.map((option) => option.itemUuid);
		return [
			this.#weaponUuid,
			this.#choices?.dialogData.dualWield?.otherItemUuid,
			...optionItems,
		].map((uuid) => this.#itemOrStrikeAt(uuid));
	}

	#itemOrStrikeAt(uuid: string | null | undefined): UsedItemOrStrike {
		if (!uuid) return null;
		if (uuid === UNARMED_STRIKE) return UNARMED_STRIKE;
		return (fromUuidSync(uuid as never) as UsedItemOrStrike) ?? null;
	}

	/** The feature that caused this attack: the item it was made through, or the item itself. */
	get #origin(): AttackOrigin {
		return attackOriginOf(this.#item, this.#options.originUuid);
	}

	/** The origin to find other creatures' rules with: it has a uuid only for an attack made through another item. */
	get #ruleOrigin(): Partial<AttackOrigin> {
		const origin = this.#origin;
		return this.#options.originUuid ? origin : { identifier: origin.identifier };
	}

	/** What the rules that reach this attack add because of the feature it was made through. */
	#offerBonuses: OfferBonus[] = [];

	/** What the Attack Roll Mode rules that reach this attack do to it. */
	#rollModeChange: AttackRollModeTotal = { advantage: 0, ignoreDisadvantage: false };

	/** The attack takes no disadvantage: the caller or a rule says so. */
	get #ignoresDisadvantage(): boolean {
		return !!this.#options.ignoreDisadvantage || this.#rollModeChange.ignoreDisadvantage;
	}

	/** The attack roll of this activation, for the uses its crit dice spend. */
	#primaryRoll: DamageRoll | null = null;

	/** Every roll of this activation has max dice, so no die is thrown. */
	#noDiceThrown = false;

	/** Charge pools the Attack Outcome rules of this attack spend by themselves. */
	#attackOutcomeCharges: AttackOutcomeCharge[] = [];

	/** What the fixed charge cost of the use still owes to each pool, by pool id, as it rolls. */
	#chargesOwed: ReadonlyMap<string, number> = new Map();

	/** The Held Changes this attack uses, which the roll spends. */
	#heldPlan: AttackHeldPlan | null = null;

	/** The kept amount this attack uses in place of a roll. */
	#keptAmount: HeldChange | null = null;

	/** The kept amount of this actor that ends with this roll, used or not. */
	#keptAmountToEnd: HeldChange | null = null;

	/** How many steps lower the target's armor counts for this attack, from the picks chosen. */
	#lowerArmorSteps = 0;

	/** With Feature Effects off, the keys of the Held Changes the player ticked; null when all apply. */
	#heldChosen: ReadonlySet<string> | null = null;

	/** What the tick of a damage multiplier gave this use. */
	#damageMultiplier = 1;

	/**
	 * Charge spends named in the activation dialog, held until the caller has
	 * spent the costs of the use. Those can still refuse the use after the
	 * rolls, and a refused use must not lose the charges with no card.
	 */
	#deferredChargeSpends: Array<{ poolId: string; count: number }> = [];

	#deferredVariableSpends: Array<{ poolId: string; count: number }> = [];

	/**
	 * Dice-pool faces named in the dialog, held for the same reason: a refused
	 * use must not have eaten the dice the player picked for it.
	 */
	#deferredPoolDice: Array<{ poolId: string; faceIndex: number }> = [];

	/**
	 * Creates a new ItemActivationManager.
	 *
	 * @param item - The item being activated.
	 * @param options - Configuration options for the activation.
	 */
	/** Warn about an unknown `@` reference in a formula of the item. `@spent`, `@cost` and this use's `rollData` are set for it. */
	#checkNodeFormula(formula: string | undefined, rollData: Record<string, unknown>): void {
		const { spent, cost } = rollData;
		checkFormulaReferences(
			formula,
			this.#actor,
			{ item: this.#item },
			{ extraRollData: { spent, ...(cost ? { cost } : {}), ...(this.#options.rollData ?? {}) } },
		);
	}

	constructor(item: NimbleBaseItem, options: ItemActivationManager.ActivationOptions) {
		this.#item = item;
		this.#options = options;

		this.#activation = foundry.utils.deepClone(
			(item.system as { activation?: Record<string, unknown> }).activation ?? {},
		);
		const need = summonNeedOf(item.actor as never, item.id ?? '');
		if (!need) return;
		this.summon = activeSummonsOf(item.actor).find(
			(cast) =>
				cast.summonIdentifier === need.summonIdentifier &&
				cast.count > 0 &&
				(options.summonId === undefined || cast.id === options.summonId),
		);
		const steps = this.summon?.upcastSteps ?? 0;
		if (!steps || !need.scaleWithSummon) return;
		applySummonScaling(this.#activation.effects ?? [], this.summon?.appliedDeltas ?? [], steps);
	}

	/**
	 * Gets the actor that owns the item being activated.
	 * @returns The actor, or null if the item has no parent actor.
	 */
	get #actor() {
		return this.#item.actor;
	}

	/**
	 * The first part of an activation: its refusals and its choices, with the dialog when one is
	 * needed. It changes only this manager, so a use can stop after it.
	 *
	 * @returns What the use chose, or null when it is refused or cancelled.
	 */
	async choose(
		actorTransformQuestions: ActorTransformQuestion[] = [],
	): Promise<ItemActivationManager.UseChoices | null> {
		const choices = await this.#makeChoices(actorTransformQuestions);
		this.#choices = choices;
		return choices && this.#useChoices(choices);
	}

	#useChoices(choices: Choices): ItemActivationManager.UseChoices {
		const options = this.#chosenOptions;
		return {
			activation: this.#activation,
			targets: [...choices.targets],
			free: this.#free,
			freeUse: this.#freeUse,
			weaponUuid: this.#weaponUuid,
			origin: this.#origin,
			alsoUsed: this.#alsoUsed,
			costs: {
				resources: [...this.#resourceCosts, ...options.costs],
				pools: options.pools,
				spell: this.#spellCost,
			},
			actionCostChanges: options.actionCostChanges,
			optionNotes: options.notes,
			freeCopy: options.freeCopy,
			casterTarget: options.casterTarget,
			upcast: this.#upcast,
			castManaSpent: this.#castManaSpent,
			invokesChaos: this.#invokesChaos,
		};
	}

	/** `actorTransformQuestions`: the creature choices of the transformation effects of the use. */
	async #makeChoices(
		actorTransformQuestions: ActorTransformQuestion[] = [],
	): Promise<Choices | null> {
		const options = this.#options;

		if (this.#item.type === 'spell' && this.#actor) {
			this.#pinnedCastTier = resolvePinnedCastTier(this.#actor, this.#item);

			// Checked on every activation path, not just the dialog, so a macro or
			// a spell without a tier control cannot cast above the caster's ladder.
			if (exceedsUnlockedSpellTier(this.#actor, this.#item, this.#castTierOptions)) {
				this.#warnAboveUnlockedTier();
				return null;
			}

			this.#spellCost = resolveSpellCost(this.#actor, this.#item, {
				castTier:
					resolveEffectiveCastTier(this.#item as unknown as SpellLike, this.#pinnedCastTier) ??
					undefined,
			});
			this.#manaCostChange = this.#castManaCostChange();
		}

		this.#resourceCosts = resourceCostsOfUse(this.#item, {
			freeOfMana: this.#free?.of.includes('mana'),
		});
		if (refuseResourceCosts(this.#actor, this.#resourceCosts)) {
			return null;
		}

		this.#useOptionGroups = useOptionGroupsOfItem(this.#actor, this.#item);

		this.#rollModeChange = attackRollModeOf(
			this.#actor as { rules?: unknown } | null,
			this.#ruleOrigin,
			{ opportunityAttack: options.opportunityAttack === true },
		);
		const rollOptions = {
			domain: this.#getItemDomain(),
			executeMacro: options.executeMacro ?? false,
			rollMode: rollModeWith(options.rollMode ?? this.#free?.rollMode ?? 0, this.#rollModeChange),
			rushedAttack: this.#ignoresDisadvantage ? undefined : options.rushedAttack,
			spendsActions: options.spendsActions,
			ignoreDisadvantage: this.#ignoresDisadvantage || undefined,
			attackOrigin: this.#origin.identifier,
			sharesOneAttack: this.#isSingleTargetAttack(),
			attackNote: options.grantedFree
				? freeAttackNote(attackOriginName(this.#origin.uuid), options.ignoresRushed === true)
				: this.#free?.aimed
					? freeUseReasonText(this.#free.reason) || undefined
					: undefined,
		};

		if (!this.#hasFittingWeapon()) return null;

		this.#diceDivision = diceDivisionOf(
			this.#actor as never,
			this.#origin.identifier,
			this.#activation.effects as EffectNode[] | undefined,
			this.#targets.map((token) => ({
				uuid: token.document.uuid ?? '',
				name: token.document.name || token.name || '',
			})),
		);
		const dialogData = await this.#resolveDialogData(
			{
				...rollOptions,
				...(this.#diceDivision ? { diceDivision: this.#diceDivision, sharesOneAttack: true } : {}),
			},
			actorTransformQuestions,
		);

		// If dialog is cancelled, don't roll
		if (!dialogData) return null;
		this.#pickWeapon(dialogData);
		if (this.#useOptionGroups.some((group) => group.withoutOwnCost)) {
			dialogData.useOptions = withRequiredSpend(this.#useOptionGroups, dialogData.useOptions);
		}

		this.#resourceCosts = await settleResourceCosts(
			this.#actor,
			this.#resourceCosts,
			dialogData.resourceAmounts,
		);
		if (refuseResourceCosts(this.#actor, this.#resourceCosts)) {
			return null;
		}

		// An option that sets the spell's cost casts it at its own tier. A pinned tier still
		// applies to an option that spends in place of the spell's cost.
		const castCostChange = chosenCastCostChange(this.#useOptionGroups, dialogData.useOptions);
		const spendsAtPinnedTier = castCostChange.replacesSpellCost && this.#pinnedCastTier !== null;
		if (
			castCostChange.manaSet !== null ||
			(castCostChange.replacesSpellCost && !spendsAtPinnedTier)
		) {
			dialogData.upcast = undefined;
		}

		this.#lowerArmorSteps = addPickRiders(this.#actor, this.#useOptionGroups, dialogData);

		// A pinned cast tier applies on every activation path, so the macro and
		// skip-dialog routes synthesize the upcast the dialog would have chosen.
		if (this.#item.type === 'spell' && !dialogData.upcast && castCostChange.manaSet === null) {
			const synthesized = synthesizePinnedUpcast(
				this.#item as unknown as SpellLike,
				this.#pinnedCastTier,
			);
			if (synthesized) {
				if (synthesized.choiceIndex !== undefined && options.upcastChoiceIndex !== undefined) {
					synthesized.choiceIndex = options.upcastChoiceIndex;
				}
				dialogData.upcast = synthesized;
			}
		}

		// Apply upcast deltas if present
		if (dialogData.upcast && this.#item.type === 'spell') {
			const spellSystem = this.#item.system as any;
			const actorSystem = this.#actor!.system as any;
			// Mana affordability only applies when mana is what the cast
			// costs; a class-declared pool cost is validated at spend time.
			// A monster has no mana.
			const flatCost = this.#spellCost?.type === 'pool';
			const enforceManaCost =
				isResourceSpendingAutomationEnabled() &&
				!flatCost &&
				!isMonsterActorType(this.#actor?.type) &&
				!this.#wholeCastFree() &&
				!castCostChange.replacesSpellCost;
			const bounds = computeUpcastBounds({
				spellTier: spellSystem.tier,
				resources: actorSystem.resources,
				highestCastTier: highestCastTier(this.#actor!, this.#item as never, this.#castTierOptions),
				enforceManaCost,
				flatCost,
				pinnedCastTier: this.#pinnedCastTier,
				manaCostChange: this.#tierManaCostChange,
				highestTier: this.#free?.highestTier,
			});
			const context = {
				spell: {
					tier: spellSystem.tier,
					scaling: spellSystem.scaling,
				},
				actor: {
					resources: {
						mana: { current: bounds.currentMana },
						highestUnlockedSpellTier: bounds.maxTier,
					},
				},
				activationData: this.#activation,
				manaToSpend: dialogData.upcast.manaToSpend,
				choiceIndex: dialogData.upcast.choiceIndex,
				// A changed cost is checked when it is spent, against the mana it really costs.
				enforceManaCost: enforceManaCost && this.#tierManaCostChange === 0,
			};

			try {
				const upcastData = applyUpcastDeltas(context);
				this.#activation = upcastData.activationData;
				this.#upcast = upcastData.upcastResult;
				// The cost was first resolved before the tier was known. Re-resolve
				// it against the tier actually cast so callers read the real cost.
				if (this.#actor) {
					this.#spellCost = resolveSpellCost(this.#actor, this.#item, {
						castTier: upcastData.upcastResult.manaSpent,
					});
				}
			} catch (error) {
				// Mapped by hand so a code without a message is a type error.
				if (error instanceof UpcastError) {
					const { warnings } = CONFIG.NIMBLE.spellUpcastDialog;
					const messageKeys: Record<UpcastErrorCode, string> = {
						cantripCannotUpcast: warnings.cantripCannotUpcast,
						spellCannotUpcast: warnings.spellCannotUpcast,
						insufficientMana: warnings.insufficientMana,
						belowBaseTier: warnings.minMana,
						aboveUnlockedTier: bounds.freeTierLimits
							? 'NIMBLE.rules.useItemFree.aboveHighestTier'
							: warnings.aboveMaxTier,
					};
					ui.notifications?.error(localize(messageKeys[error.refusal.code], error.refusal.data));
					console.warn('Nimble | Upcast refused:', error.message);
					return null;
				}

				const errorMessage = error instanceof Error ? error.message : 'Unknown error';
				ui.notifications?.error(
					localize(CONFIG.NIMBLE.spellUpcastDialog.warnings.upcastFailed, {
						error: errorMessage,
					}),
				);
				return null;
			}
		}

		// An option goes only with a cast at a tier the caster has unlocked, on every path.
		if ((dialogData.useOptions?.length ?? 0) > 0 && this.#castsAboveUnlockedTier()) {
			this.#warnAboveUnlockedTier();
			return null;
		}

		this.#freeUse = dialogData.freeUse === true && this.#offersFreeUse();

		const lessMana =
			dialogData.lessMana === true &&
			!this.#wholeCastFree() &&
			this.#spellCost?.type === 'mana' &&
			this.#spellCost.amount > 0;
		if (lessMana) this.#invokesChaos = true;
		this.#spellCost = spellCostWithOptions(
			this.#spellCost,
			{ ...castCostChange, manaCostChange: this.#manaCostChange, lessMana },
			this.#wholeCastFree(),
		);

		if (castCostChange.replacesSpellCost) this.#spellCost = { type: 'none' };
		const chosenOptions = await settleUseOptions(
			this.#actor,
			this.#useOptionGroups,
			dialogData.useOptions,
			this.#castManaSpent,
			this.#activation,
		);
		if (!chosenOptions) return null;
		this.#chosenOptions = chosenOptions;

		const chose = await answerActorTransformQuestions({
			effects: this.#activation.effects ?? [],
			questions: actorTransformQuestions,
			answered: { formCreatures: dialogData.formCreatures, formFeatures: dialogData.formFeatures },
			ask: async (questions) =>
				this.#actor &&
				dependencies.openActorTransformCreatureWindow(this.#actor, {
					title: this.#item.name ?? '',
					questions,
				}),
		});
		if (!chose) return null;

		// Resolve the first target's domain for targetCondition evaluation
		const targetDomain = this.#getSoleTargetDomain();
		this.#applyChosenWeapon();
		this.#divideDice(dialogData);
		return {
			dialogData,
			targetDomain,
			targets: this.#targets,
			firstTarget: this.#free && !this.#free.aimed ? null : firstTargetActor(),
		};
	}

	/**
	 * The second part of an activation: the rolls for its damage and healing effects, made with
	 * the choices of `choose`. With no choices yet, it makes them first.
	 *
	 * @returns Object containing `rolls` (array of Roll/DamageRoll), `activation` data,
	 *          and `rollHidden` flag. Returns `{ activation: null, rolls: null }` if cancelled.
	 */
	async getData({ chargesOwed = new Map() }: { chargesOwed?: ReadonlyMap<string, number> } = {}) {
		this.#chargesOwed = chargesOwed;
		const choices = this.#choices ?? (await this.#makeChoices());
		this.#choices = null;
		if (!choices) return { activation: null, rolls: null };
		const { dialogData, targets } = choices;
		if (!this.#keepChosenEffect(dialogData)) return { activation: null, rolls: null };

		const incomingAttackPlan = computeIncomingAttackPlan(
			this.#getSoleTargetToken(targets),
			this.#actor as OfferingActor,
			{
				delivery: this.#getAttackDelivery(),
				itemUuid: this.#item.uuid,
				...(this.#weapon ? { weaponUuid: this.#weapon.uuid } : {}),
				source: attackSourceOf(this.#item, this.#weaponUuid),
				stats: statsInFormula(dialogData.rollFormula || this.#firstDamageFormula()),
				upcastSteps: this.#upcast?.upcastSteps ?? 0,
				origin: this.#ruleOrigin,
			},
		);

		// Hold what the dialog spent until the caller has spent the costs.
		// The dialog already included the dice faces in rollFormula above. Settled
		// before the rolls so the spend and the `@spent` the formulas resolve
		// against are capped by one reading of the pools.
		this.#deferPoolSpends(dialogData);

		this.#heldChosen = heldChosenOf(dialogData.heldChosen);
		const keptAmount = keptAmountOfRoll(this.#actor, this.#item, {
			tick: dialogData.keptAmount,
			chosen: this.#heldChosen,
		});
		this.#keptAmount = keptAmount.kept;
		this.#keptAmountToEnd = keptAmount.toEnd;
		const tickMultiplier =
			dialogData.damageMultiplier !== true
				? 1
				: ((damageMultiplierOf(this.#item) ?? damageMultiplierOf(this.#weapon))?.multiplier ?? 1);
		this.#damageMultiplier = this.#keptAmount
			? 1
			: tickMultiplier * (this.#free?.damageMultiplier ?? 1);
		if (this.#keptAmount) {
			dialogData.maxDamage = null;
			dialogData.dualWield = undefined;
			dialogData.conditionalDamages = [];
		}

		this.#maxDamage = resolveMaxDamage(
			this.#actor as never,
			this.#item as never,
			dialogData.maxDamage,
		);

		if (this.#free?.noTempHp && this.#activation.effects) {
			this.#activation.effects = withoutTempHp(this.#activation.effects as EffectNode[]);
		}
		let rolls: (Roll | DamageRoll)[] = [];
		rolls = await this.#getRolls(choices, incomingAttackPlan);
		fixSaveDCs(this.#activation?.effects, this.#actor as never);
		if (this.#isSingleTargetAttack()) {
			this.#activation.targets = { ...this.#activation.targets, singleTargetAttack: true };
		}

		return {
			rolls,
			activation: this.#activation,
			rollHidden: dialogData.rollHidden ?? false,
			incomingReactions: this.#appliedIncomingReactions,
			rerollHistory: this.#rerollHistory,
			primaryDieBonuses: this.#primaryDieBonuses,
			noDiceThrown: this.#noDiceThrown,
			dualWieldKeep: this.#dualWieldKeep,
		};
	}

	/**
	 * How this activation reaches its target, read off `activationData` rather
	 * than off the item so it reflects any upcast the manager already applied.
	 */
	#firstDamageFormula(): string {
		const nodes = flattenEffectsTree(this.#activation?.effects ?? []);
		const node = nodes.find((each) => each.type === 'damage') as { formula?: string } | undefined;
		return node?.formula ?? '';
	}

	#getAttackDelivery(): AttackDelivery {
		return deliveryOfAttack(this.#activation, this.#actor, this.#item);
	}

	/**
	 * Creates Roll instances for all damage and healing effects in the activation.
	 *
	 * Processes the effect tree and creates:
	 * - DamageRoll for the first damage effect (with critical/miss tracking)
	 * - Standard Roll for subsequent damage effects and all healing effects
	 *
	 * Special handling:
	 * - Skips rolling for certain item types (ancestry, ancestryBonus, background, boon,
	 *   class, subclass)
	 * - Applies healing potion bonuses to consumable healing effects
	 * - Minions cannot score critical hits
	 *
	 * @param choices - What `choose` settled: the dialog configuration and the targets.
	 * @returns Array of evaluated Roll/DamageRoll instances.
	 */
	async #getRolls(
		{ dialogData, targetDomain, targets, firstTarget }: Choices,
		incomingAttackPlan?: IncomingAttackPlan,
	): Promise<(Roll | DamageRoll)[]> {
		if (
			['ancestry', 'ancestryBonus', 'background', 'boon', 'class', 'subclass'].includes(
				this.#item.type,
			)
		)
			return [];

		const effects = this.#activation?.effects ?? [];
		const updatedEffects: EffectNode[] = [];
		const rolls: (Roll | DamageRoll)[] = [];
		const healingRollsAtMax = new Set<Roll | DamageRoll>();
		// `@spent` is only meaningful for this activation, so it is added here
		// rather than on the actor's roll data. Absent a variable spend it is 0,
		// which keeps a formula referencing it from failing to parse. `rollData`
		// is the same kind of per-use number, such as a check total, and it wins
		// over a same-named value on the actor.
		const activationRollData = {
			...(this.#actor?.getRollData() ?? {}),
			spent: this.#resolveSpentCharges(),
			...(hasResourceCostRules(this.#item)
				? { cost: resourceCostRollData(this.#resourceCosts) }
				: {}),
			...(this.#options.rollData ?? {}),
		};
		let foundDamageRoll = false;
		// The primary damage node and its incoming-attack plan, resolved after the
		// roll evaluates (automatic rerolls need the outcome).
		let primaryAttackNode: EffectNode | null = null;
		let dualWieldFirst: {
			formula: string;
			options: DamageRoll.Options;
			damageType: string;
		} | null = null;
		let primaryDamageNode: EffectNode | null = null;
		let primaryDamagePlan: IncomingAttackPlan | null = null;

		// Check if item is a consumable (healing bonuses only apply to healing nodes, gated below)
		const itemSystem = this.#item.system as { objectType?: string };
		const isConsumable = itemSystem.objectType === 'consumable';

		// Get healing bonus from actor if applicable
		const actorSystem = this.#actor?.system as
			| {
					healingPotionBonus?: number;
			  }
			| undefined;
		const healingBonus = isConsumable ? (actorSystem?.healingPotionBonus ?? 0) : 0;

		// Determine delivery (melee/ranged) and source (weapon/spell) for damage bonus filtering.
		// A hero item with no attack type has no delivery, and damage bonuses are skipped
		// entirely: non-attack items (consumables, utilities) receive no attack damage bonuses.
		const delivery = this.#getAttackDelivery();
		// Source classification: spells are 'spell', everything else (weapons, monster features,
		// class features) is 'weapon'. Monster features are physical attacks, not spells.
		const source = this.#item.type === 'spell' ? 'spell' : 'weapon';

		// A damage step after the attack that throws no dice, as at a cost of 0 mana, is left off the
		// card with the steps under it.
		const leftOff = new Set<string>();
		for (const node of flattenEffectsTree(effects)) {
			if (
				(node.parentNode && leftOff.has(node.parentNode)) ||
				(node.type === 'damage' &&
					foundDamageRoll &&
					!node.deferredRoll &&
					throwsNoDice(node.formula ?? '', activationRollData))
			) {
				leftOff.add(node.id);
				continue;
			}
			if (node.type === 'damage' && this.#damageMultiplier !== 1) {
				node.damageMultiplier = this.#damageMultiplier;
			}
			// A deferred damage node is left unrolled and does not claim the primary
			// damage slot: its damage lands on a later trigger than the activation,
			// so the card offers a Roll Damage button and rolls it then.
			if ((node.type === 'damage' && !node.deferredRoll) || node.type === 'healing') {
				let roll: Roll | DamageRoll;

				if (node.type === 'damage' && !foundDamageRoll) {
					const { canCrit, canMiss } = node;
					const actorTags = (this.#actor as { tags?: Set<string> } | null)?.tags;
					const isMinion =
						actorTags?.has('minion') ?? (this.#actor?.type as string | undefined) === 'minion';

					// Flunkies cannot crit but can still miss, same as minions.
					const actorDetails = (this.#actor?.system as { details?: { isFlunky?: boolean } } | null)
						?.details;
					const isFlunky = actorDetails?.isFlunky ?? false;

					// Multi-target and AoE attacks share a single roll applied to all
					// targets, so they cannot crit and cannot miss (Core:1403). AoE comes
					// from a defined activation template shape; a Multi-target Attack has
					// two or more targets and no area. The item's target count alone is
					// not a signal.
					const activation = (this.#item.system as any)?.activation;
					const templateShape: string = activation?.template?.shape ?? '';
					// The acquireTargetsFromTemplate flag marks intentional AoE items;
					// a bare template shape can be a stale leftover in item data.
					const isAoE = !!activation?.acquireTargetsFromTemplate && templateShape !== '';
					const targetCount = targets.length;
					const multiTarget = !isAoE && targetCount > 1 && !this.#isSingleTargetAttack();

					// A wielder lacking proficiency in this weapon's type cannot crit.
					const lacksProficiency =
						this.#chosenWeapon?.uuid === UNARMED_STRIKE
							? !hasUnarmedProficiency(this.#actor as any)
							: !hasWeaponProficiency(this.#actor as any, (this.#weapon ?? this.#item) as any);

					const resolvedCanCrit =
						isAoE || multiTarget || isMinion || isFlunky || lacksProficiency
							? false
							: (canCrit ?? true);
					// Minions cannot crit but can still miss — the asymmetry with
					// resolvedCanCrit above is intentional.
					const resolvedCanMiss = isAoE || multiTarget ? false : isMinion || (canMiss ?? true);
					node.rollMode = dialogData.rollMode ?? 0;
					if (dialogData.dualWield) this.#dualWield = true;
					node.rollMode = activatedWeaponRollMode(node.rollMode, dialogData.dualWield);

					// Check if item has vicious property
					const itemSystem = (this.#weapon ?? this.#item).system as {
						properties?: { selected?: string[] };
					};
					const isVicious = itemSystem.properties?.selected?.includes('vicious') ?? false;

					// Use modified formula if provided
					this.#checkNodeFormula(dialogData.rollFormula || node.formula, activationRollData);
					let formula = withDiceCountsWorkedOut(
						normalizeDamageRollFormula(dialogData.rollFormula || node.formula),
						activationRollData,
					);

					const damageParts: DamagePart[] = [];
					// Apply damage bonuses filtered by delivery, source, damage type, and target
					if (delivery) {
						damageParts.push(
							...getDamageBonusParts(
								this.#actor,
								delivery,
								source,
								node.damageType,
								targetDomain,
								this.#attackItemIdentifiers(),
								this.#origin.identifier,
							),
						);
						const numericBonus = getDamageBonusTotal(
							this.#actor,
							delivery,
							source,
							node.damageType,
							targetDomain,
							this.#attackItemIdentifiers(),
							this.#origin.identifier,
						);
						if (numericBonus > 0) {
							formula = `${formula} + ${numericBonus}`;
						}
						for (const diceFormula of getDamageBonusFormulas(
							this.#actor,
							delivery,
							source,
							node.damageType,
							targetDomain,
							this.#attackItemIdentifiers(),
							this.#origin.identifier,
						)) {
							formula = `${formula} + ${diceFormula}`;
						}
					}

					// An area roll has no Primary Die outcome, so it gets no Primary Die Bonus.
					this.#primaryDieBonuses = isAoE
						? []
						: collectPrimaryDieBonuses(
								this.#actor as { rules?: unknown[] } | null,
								delivery,
								(this.#getSoleTargetToken(targets)?.actor ?? null) as OtherCreature | null,
								this.#origin.identifier,
							);
					const isAttack = isAttackRoll(this.#activation?.targets?.attackType, node);
					this.#heldPlan = attackHeldPlanOf({
						attacker: this.#actor,
						target: firstTarget,
						area: isAoE,
						attack: isAttack,
						delivery,
						kept: this.#keptAmount,
						keptToEnd: this.#keptAmountToEnd,
						noDisadvantageToIgnore: !!this.#maxDamage || this.#ignoresDisadvantage,
						extraDamage: true,
						chosen: this.#heldChosen,
					});
					this.#primaryDieBonuses.push(...this.#heldPlan.bonusLines());
					const offerBonuses = collectOfferBonuses(
						this.#actor as { rules?: unknown } | null,
						this.#ruleOrigin,
					);
					this.#offerBonuses = offerBonuses;
					const offerAdded = addOfferBonuses(formula, offerBonuses, isAoE);
					formula = offerAdded.formula;
					damageParts.push(...offerAdded.damageParts);
					this.#primaryDieBonuses.push(...offerAdded.primaryDieBonuses);
					const ruleBonus = this.#primaryDieBonuses.reduce((sum, line) => sum + line.value, 0);
					const attackOutcome = collectAttackOutcome({
						attacker: this.#actor as { rules?: unknown } | null,
						target: (this.#getSoleTargetToken(targets)?.actor ?? null) as {
							rules?: unknown;
						} | null,
						delivery,
						itemUuid: this.#item.uuid,
						...(this.#weapon ? { weaponUuid: this.#weapon.uuid } : {}),
						canCrit: resolvedCanCrit,
						canMiss: resolvedCanMiss,
						damageTypes: node.damageType ? [node.damageType] : [],
						chargesOwed: (identifier) =>
							this.#chargesOwed.get(rulePoolState(this.#actor, identifier)?.key ?? '') ?? 0,
					});
					this.#attackOutcomeCharges =
						this.#maxDamage?.rule.use === 'damage' ? [] : attackOutcome.charges;
					const damageOptions: DamageRoll.Options & { rollModeSources?: number[] } = {
						canCrit: resolvedCanCrit,
						...attackOutcome.options,
						...(multiTarget
							? {
									multiTarget,
									multiTargetDetail: {
										targets: targetCount,
										couldCrit: !isMinion && !isFlunky && !lacksProficiency && (canCrit ?? true),
										couldMiss: isMinion || (canMiss ?? true),
									},
								}
							: {}),
						rollMode: node.rollMode ?? 0,
						...(isMinion && resolvedCanMiss ? { minionPool: true } : {}),
						primaryDieValue: dialogData.primaryDieValue ?? 0,
						primaryDieModifier: (Number(dialogData.primaryDieModifier) || 0) + ruleBonus,
						isVicious,
					};
					if (isVicious && damageOptions.outcomeSources?.vicious) {
						const { vicious: _named, ...sources } = damageOptions.outcomeSources;
						damageOptions.outcomeSources = sources;
					}
					markOfferOnRollOptions(damageOptions, this.#origin);
					if (damageParts.length > 0) damageOptions.damageParts = damageParts;
					const critDice = resolvedCanCrit
						? collectCritDice(this.#actor as { rules?: unknown } | null, delivery)
						: [];
					if (critDice.length > 0) damageOptions.critDice = critDice;
					applyMaxDamageToRollOptions(damageOptions, this.#maxDamage, resolvedCanCrit);
					// Forward the optional rollMode source list so DamageRoll can
					// compute the net rollMode itself (advantage and disadvantage
					// cancel 1-for-1). Only attached when callers supplied the
					// array, to preserve backwards compatibility with single-source
					// callers (and existing constructor-call test expectations).
					if (Array.isArray(this.#options.rollModeSources)) {
						damageOptions.rollModeSources = this.#options.rollModeSources;
					}
					const usedConditions: ConditionRollMode[] =
						isAttack && !this.#keptAmount && !this.#maxDamage
							? (dialogData.conditionRollModes ?? this.#conditionsWithNoWindow(isAoE, targets))
							: [];
					if (usedConditions.length > 0) {
						damageOptions.rollModeSources = withConditionSources(
							damageOptions.rollModeSources ?? [damageOptions.rollMode],
							usedConditions,
						);
						damageOptions.conditionRollModes = usedConditions;
					}

					// The target's incoming-attack rules only apply to actual attacks
					// with a resolvable single target; an AoE roll is shared by every
					// target, so one target's defensive rules must not modify it.
					const incomingApplies = !isAoE && incomingAttackPlan != null;
					if (incomingApplies) {
						if (incomingAttackPlan.disadvantageCount > 0) {
							const sources = Array.isArray(damageOptions.rollModeSources)
								? [...damageOptions.rollModeSources]
								: [damageOptions.rollMode];
							for (let i = 0; i < incomingAttackPlan.disadvantageCount; i += 1) {
								sources.push(-1);
							}
							damageOptions.rollModeSources = sources;
						}
						if (incomingAttackPlan.forceMiss) damageOptions.forceMiss = true;
						if (incomingAttackPlan.missThreshold > DEFAULT_MISS_THRESHOLD) {
							damageOptions.missThreshold = incomingAttackPlan.missThreshold;
						}
						if (incomingAttackPlan.appliedEntries.length > 0) {
							(damageOptions as { incomingAttackModifiers?: unknown }).incomingAttackModifiers =
								incomingAttackPlan.appliedEntries;
						}
						primaryDamageNode = node;
						primaryDamagePlan = incomingAttackPlan;
					}

					if (this.#ignoresDisadvantage) removeDisadvantage(damageOptions);
					if (this.#options.grantedCannotMiss) {
						grantCannotMiss(damageOptions, this.#options.grantedCannotMiss);
					}
					if (this.#options.grantedCrit) grantCrit(damageOptions, this.#options.grantedCrit);
					this.#heldPlan.applyToRoll(damageOptions);
					if (attackOutcome.options.ignoreArmor) node.ignoreArmor = true;
					const kept = this.#keptAmount;
					roll = new dependencies.DamageRoll(
						kept ? String(kept.value) : formula,
						activationRollData as DamageRoll.Data,
						kept ? keptAmountRollOptions(damageOptions, kept.label) : damageOptions,
					);
					if (kept) this.#attackOutcomeCharges = [];
					if (dialogData.dualWield?.otherItemUuid) {
						dualWieldFirst = { formula, options: damageOptions, damageType: node.damageType ?? '' };
					}
					// A formula with no die has no Primary Die to add to.
					if (!(roll as DamageRoll).primaryDie) {
						this.#primaryDieBonuses = [];
						this.#heldPlan = this.#heldPlan.withoutPrimaryDie();
					}

					foundDamageRoll = true;
					primaryAttackNode = node;
				} else {
					let formula = this.#keptAmount && node.type === 'damage' ? '0' : node.formula || '0';

					// Apply healing bonus dice if applicable
					if (node.type === 'healing' && node.healingType !== 'setHp' && healingBonus > 0) {
						formula = this.#applyHealingBonus(formula, healingBonus);
					}

					this.#checkNodeFormula(node.formula, activationRollData);
					// The extra `spent` key widens the roll data past Roll's default
					// EmptyObject parameter, which the two types will not narrow between.
					roll = new Roll(formula, activationRollData) as unknown as Roll;
				}

				const healingAtMax = prepareHealingAtMax(node, this.#maxDamage);
				await roll.evaluate(healingAtMax ? { maximize: true } : {});
				if (healingAtMax) healingRollsAtMax.add(roll);

				// Resolve outcome-dependent incoming behavior for the primary damage
				// roll: run any automatic reroll (e.g. "reroll incoming crits") and
				// filter interactive offers whose trigger the outcome does not meet.
				if (node === primaryDamageNode && primaryDamagePlan) {
					const rollData = activationRollData as DamageRoll.Data;
					const result = await applyPostRollIncomingBehavior(
						roll as DamageRoll,
						primaryDamagePlan,
						async (formula, options) => {
							const rerolled = new dependencies.DamageRoll(
								formula,
								rollData,
								options as unknown as DamageRoll.Options,
							);
							await rerolled.evaluate();
							return rerolled;
						},
					);
					roll = result.roll;
					if (result.discardedRoll) {
						(node as { discardedRoll?: unknown }).discardedRoll = result.discardedRoll;
					}
					this.#appliedIncomingReactions = result.stampEntries;
					this.#rerollHistory = result.rerollHistory;
				}

				if (node === primaryAttackNode) this.#primaryRoll = roll as DamageRoll;
				if (node === primaryAttackNode && dualWieldFirst && dialogData.dualWield) {
					const keep = await rollOtherWeapon({
						actor: this.#actor,
						item: this.#item,
						DamageRollClass: dependencies.DamageRoll,
						first: roll as DamageRoll,
						firstFormula: dualWieldFirst.formula,
						firstOptions: dualWieldFirst.options,
						choice: dialogData.dualWield,
						context: {
							rollData: activationRollData as DamageRoll.Data,
							rollMode: dialogData.rollMode ?? 0,
							delivery,
							source: source as never,
							targetDomain: targetDomain as never,
							damageType: dualWieldFirst.damageType,
						},
					});
					if (keep) this.#dualWieldKeep = keep;
				}
				node.roll = roll.toJSON() as Record<string, unknown>;
				rolls.push(roll);
			}

			updatedEffects.push(node);
		}

		this.#noDiceThrown =
			this.#keptAmount !== null || noDiceThrown(this.#maxDamage, rolls, healingRollsAtMax);

		// Typed conditional-bonus damage (e.g. a marked-target rule granting a
		// specific type) rolls as its own damage effect: the primary roll carries
		// a single damage type, so folding a differently-typed bonus into it would
		// mislabel the bonus. Like the item's secondary damage nodes, these are
		// plain Rolls (no crit/miss doubling). Untyped conditional damage is
		// already folded into the first node via `rollFormula`.
		for (const part of await rollConditionalDamage(
			this.#actor!,
			dialogData.conditionalDamages ?? [],
		)) {
			updatedEffects.push(part.node);
			rolls.push(part.roll);
		}
		for (const part of await rollTypedOfferDamage(this.#offerBonuses)) {
			updatedEffects.push(part.node);
			rolls.push(part.roll);
		}
		for (const part of (await this.#heldPlan?.rollExtraDamage(this.#actor!.getRollData())) ?? []) {
			updatedEffects.push(part.node);
			rolls.push(part.roll);
		}

		// Pool nodes mutate actor state, so their application is deferred until
		// the caller has spent the costs. See applyDeferredPoolNodes().
		//
		// Enumerate from the FLAT list so no node can be missed: the tree
		// reconstruction only re-parents children of damage/savingThrow nodes and
		// silently drops the rest, so a pool node authored under any other parent
		// would never be applied. Prefer the reconstructed clone whenever the tree
		// kept it, because results must land on the objects the chat card
		// serializes; nodes the tree dropped fall back to the flat node, which
		// still applies even though it has nowhere to render.
		//
		// Rebuilding the tree here is also what reflects every roll added above
		// back into the activation data.
		if (this.#lowerArmorSteps > 0) {
			for (const node of updatedEffects) {
				if (node.type === 'damage') node.lowerArmorSteps = this.#lowerArmorSteps;
			}
		}
		this.#activation.effects = dependencies.reconstructEffectsTree(updatedEffects);
		const renderedNodesById = ItemActivationManager.#indexNodesById(
			this.#activation.effects as EffectNode[],
		);
		this.#deferredPoolNodes = updatedEffects
			.filter((node): node is PoolNode => node?.type === 'pool')
			.map((node) => (renderedNodesById.get(node.id) as PoolNode | undefined) ?? node);

		return rolls;
	}

	/** Depth-first walk of an effects tree, indexing every node by its id. */
	static #indexNodesById(nodes: EffectNode[] | undefined): Map<string, EffectNode> {
		const found = new Map<string, EffectNode>();
		const walk = (node: EffectNode | null | undefined): void => {
			if (!node) return;
			if (node.id) found.set(node.id, node);
			const branching = node as {
				on?: Record<string, EffectNode[] | undefined>;
				sharedRolls?: EffectNode[];
			};
			for (const children of Object.values(branching.on ?? {})) {
				for (const child of children ?? []) walk(child);
			}
			for (const child of branching.sharedRolls ?? []) walk(child);
		};
		for (const node of nodes ?? []) walk(node);
		return found;
	}

	/**
	 * Persist consumption of pool dice the player spent in the activation dialog.
	 * The dialog already added their face values to the damage formula; this is
	 * the bookkeeping step that removes those faces from the pool's flag state.
	 *
	 * Indices in `consumedPoolDice` are dialog-snapshot indices — multiple dice
	 * from the same pool are removed in descending index order so earlier
	 * removals don't shift later indices.
	 */
	async #consumePoolDice(receipt: UseReceipt): Promise<void> {
		const consumed = this.#deferredPoolDice;
		this.#deferredPoolDice = [];
		if (consumed.length < 1) return;

		const actor = this.#actor as Actor.Implementation | null;
		if (!actor) return;

		const byPool = new Map<string, number[]>();
		for (const entry of consumed) {
			if (!entry || typeof entry.poolId !== 'string') continue;
			const indices = byPool.get(entry.poolId) ?? [];
			indices.push(entry.faceIndex);
			byPool.set(entry.poolId, indices);
		}

		for (const [poolId, indices] of byPool) {
			const pool = dicePoolById(actor, poolId);
			if (!pool) continue;
			const before = [...pool.faces];
			const currentFaces = [...pool.faces];
			const sortedIndices = [...indices].sort((a, b) => b - a);
			for (const index of sortedIndices) {
				if (index >= 0 && index < currentFaces.length) {
					currentFaces.splice(index, 1);
				}
			}

			if (await setPoolFaces(actor, poolId, currentFaces)) {
				receipt.add(() => setPoolFaces(actor, poolId, before, 'refund'));
			}
		}
	}

	/**
	 * The most each of this item's variable consumers can spend right now, keyed
	 * by pool id.
	 *
	 * Two claims come off the same pool later in the activation and are reserved
	 * rather than spent twice over: what the item's own fixed charge cost still
	 * owes (`#chargesOwed`, none once it is paid), and any rollable charges the
	 * player also chose to spend from that pool.
	 */
	#getVariableChargeCeilings(
		rollableSpends: Array<{ poolId: string; count: number }> = [],
	): Map<string, number> {
		const ceilings = new Map<string, number>();

		const actor = this.#actor;
		if (actor?.type !== 'character') return ceilings;

		const variablePoolIds = new Set(
			getChargeConsumers(
				actor as unknown as CharacterActorLike,
				this.#item as unknown as RuleBackedItem,
				{ includeVariable: true },
			)
				.filter((consumer) => consumer.variable)
				.map((consumer) => consumer.poolId),
		);
		if (variablePoolIds.size < 1) return ceilings;

		for (const poolId of variablePoolIds) {
			const current = chargePoolById(actor, poolId)?.current ?? 0;
			const rollable = rollableSpends
				.filter((entry) => entry?.poolId === poolId)
				.reduce((total, entry) => total + Math.max(0, Math.floor(Number(entry.count) || 0)), 0);
			const owed = this.#chargesOwed.get(poolId) ?? 0;
			ceilings.set(poolId, Math.max(0, current - owed - rollable));
		}

		return ceilings;
	}

	/**
	 * What the item's own formulas read as `@spent`: the variable spends the
	 * dialog submitted, after `#deferPoolSpends` capped them at what their pools
	 * can pay. Reading the deducted numbers rather than a separate total from the
	 * dialog is what keeps the effect and the pool in step when a pool moved
	 * underneath the open dialog.
	 */
	#resolveSpentCharges(): number {
		return this.#deferredVariableSpends.reduce((total, entry) => total + entry.count, 0);
	}

	/**
	 * The dialog's variable spends, each capped at what its pool can still pay.
	 * The dialog bounded the player's choice against a snapshot taken when it
	 * opened, which the pool may have moved out from under.
	 */
	#clampVariableSpends(
		entries: unknown,
		rollableSpends: Array<{ poolId: string; count: number }>,
	): Array<{ poolId: string; count: number }> {
		if (!Array.isArray(entries)) return [];

		const ceilings = this.#getVariableChargeCeilings(rollableSpends);
		const clamped: Array<{ poolId: string; count: number }> = [];
		for (const entry of entries as Array<{ poolId?: unknown; count?: unknown }>) {
			if (!entry || typeof entry.poolId !== 'string') continue;
			const count = Math.max(0, Math.floor(Number(entry.count) || 0));
			const ceiling = ceilings.get(entry.poolId);
			if (ceiling === undefined) continue;
			const allowed = Math.min(count, ceiling);
			if (allowed < 1) continue;
			clamped.push({ poolId: entry.poolId, count: allowed });
		}

		return clamped;
	}

	/**
	 * Collect what the dialog spent, to be applied once the caller has spent the
	 * costs. See `#deferredChargeSpends` and `#deferredPoolDice`.
	 */
	#deferPoolSpends(dialogData: ItemActivationManager.DialogData): void {
		const charges = dialogData.consumedChargePools;
		this.#deferredChargeSpends = Array.isArray(charges) ? [...charges] : [];
		this.#deferredVariableSpends = this.#clampVariableSpends(
			dialogData.consumedVariableCharges,
			this.#deferredChargeSpends,
		);

		const dice = dialogData.consumedPoolDice;
		this.#deferredPoolDice = Array.isArray(dice) ? [...dice] : [];
	}

	/**
	 * Persist consumption of charge-pool charges the player spent in the dialog:
	 * both rollable charges, whose dice the dialog already added to the damage
	 * formula, and variable spends, whose amount the item's own effects read as
	 * `@spent`. Either way this step decrements the pool by what was spent.
	 *
	 * Skipped with spending automation off, which leaves the pool for the table
	 * to track. The dialog still asks for the amount: it feeds the item's own
	 * effect formulas, so suppressing it would heal for nothing rather than
	 * hand the count back to the GM.
	 */
	async #consumeChargePools(receipt: UseReceipt): Promise<void> {
		const consumed = [...this.#deferredChargeSpends, ...this.#deferredVariableSpends];
		this.#deferredChargeSpends = [];
		this.#deferredVariableSpends = [];
		receipt.addCharges(
			await spendChosenCharges(this.#actor as Actor.Implementation | null, consumed),
		);
	}

	/**
	 * Apply the pool side effects collected during getData: the pool effect
	 * nodes, and the dice and charges the activation dialog spent. All mutate
	 * actor state, so they must not run until the caller has spent the costs;
	 * results are recorded on the same node objects the activation data
	 * references, so the chat card still renders them. Safe to call once per
	 * activation. All it spends goes on `receipt`.
	 */
	async applyDeferredPoolNodes(
		receipt: UseReceipt,
		events: ActivationEvents | null = null,
	): Promise<void> {
		const nodes = this.#deferredPoolNodes;
		this.#deferredPoolNodes = [];
		for (const node of nodes) {
			await this.#applyPoolNode(node, events, receipt);
		}
		await this.#consumePoolDice(receipt);
		await this.#consumeChargePools(receipt);
		const outcomeCharges = this.#attackOutcomeCharges;
		this.#attackOutcomeCharges = [];
		for (const identifier of attackOutcomeChargesToSpend(outcomeCharges, this.#primaryRoll)) {
			receipt.add(await spendRuleChargeWithReceipt(this.#actor, identifier));
		}
		if (this.#heldPlan) receipt.add(await this.#heldPlan.spend(events));
		else if (this.#keptAmountToEnd) {
			receipt.add(await spendHeldChanges([this.#keptAmountToEnd], events));
		}
		this.#heldPlan = null;
		this.#keptAmountToEnd = null;
		receipt.add(...(await spendCritDiceUses(this.#actor as Actor | null, this.#primaryRoll)));
		if (this.#dualWield) receipt.add(await markDualWieldUse(this.#actor as never));
		receipt.add(await spendMaxDamageCharge(this.#actor, this.#maxDamage));
	}

	/**
	 * Apply a `pool` effect node: mutate a dice or charge pool on the source
	 * actor as a side effect of item activation. Records the outcome on the
	 * node itself so the chat-card renderer can display what happened.
	 *
	 * Routes by (poolType, action):
	 *   dice  + rollDie   -> roll `value` dice into the pool (one at a time)
	 *   dice  + rollPool  -> roll the full pool fresh (max dice)
	 *   dice  + clear     -> empty the pool
	 *   dice  + maximizeDie -> raise the lowest `value` faces to the die max
	 *   charge + fillCount -> add `value` charges (clamped to max)
	 *   charge + clear     -> set current to 0
	 *
	 * Skipped (with a skipReason) if predicate fails, actor missing, or the
	 * action is not meaningful for the pool type.
	 */
	async #applyPoolNode(
		node: PoolNode,
		events: ActivationEvents | null,
		receipt: UseReceipt,
	): Promise<void> {
		const actor = this.#actor as Actor.Implementation | null;
		if (!actor) {
			node.result = { applied: false, skipReason: 'noActor' };
			return;
		}

		const rawPredicate = node.predicate;
		if (rawPredicate && Object.keys(rawPredicate).length > 0) {
			const predicate = new Predicate(rawPredicate as object as RawPredicate);
			const domain =
				(actor as { getDomain?: () => string[] | Set<string> }).getDomain?.() ?? new Set<string>();
			const domainSet = domain instanceof Set ? domain : new Set(domain);
			if (!predicate.test(domainSet)) {
				node.result = { applied: false, skipReason: 'predicate' };
				if (isDebugModeEnabled()) {
					const itemName = this.#item.name ?? node.poolIdentifier;
					ui.notifications?.info(
						game.i18n.format('NIMBLE.activationEffects.poolNode.debugPredicateSkipped', {
							item: itemName,
							pool: node.poolIdentifier,
							predicate: JSON.stringify(rawPredicate),
						}),
					);
				}
				return;
			}
		}

		const count = Math.max(0, Math.floor(Number(node.value) || 0));
		const poolId = node.poolIdentifier;

		if (node.poolType === 'dice') {
			const readPool = (): { label?: string; faces: number[] } => {
				const pool = dicePoolById(actor, poolId);
				return { label: pool?.label, faces: pool?.faces ?? [] };
			};

			// Authors opt in to suppressing the roll helper's own chat card per
			// effect node: set when the feature's activation card already
			// displays the rolled faces (e.g. Rage). Defaults to false so
			// existing data keeps emitting the standalone roll card.
			// In an item use the roll is a line on the item card, not a card of its own; the
			// 3D dice still show.
			const asLine = node.suppressChat !== true && !!events;
			const suppressChat = node.suppressChat === true || asLine;
			const showDice = asLine;
			// The pool as `setPoolFaces` reads it, to put back when the use fails.
			const facesBefore = dicePoolById(actor, poolId)?.faces;
			const giveBackDice = () => {
				if (facesBefore) {
					receipt.add(() => setPoolFaces(actor, poolId, [...facesBefore], 'refund'));
				}
			};
			const rollLine = async (
				label: string | undefined,
				faces: number[],
				raised: RaisedFace[] = [],
			) => {
				if (!asLine || !events || faces.length < 1) return;
				await events.add([poolRollEvent(this.#item, label ?? poolId, faces, raised)]);
			};

			if (node.action === 'rollDie') {
				const before = readPool();
				let applied = false;
				// Capture every face that came up, including rolls that didn't
				// land in the pool because it was at max. RAW (Berserker Rage):
				// "If you are already at your max, roll as normal and decide
				// which ones to keep." The chat card displays these so the
				// player can see what was rolled.
				const rolledFaces: number[] = [];
				const raised: RaisedFace[] = [];
				for (let i = 0; i < count; i += 1) {
					const result = await rollDieIntoPool(actor, poolId, {
						suppressChat,
						showDice,
						emitChange: false,
					});
					if (result.face !== null) rolledFaces.push(result.face);
					if (result.face !== null && result.raisedFrom !== undefined) {
						raised.push({ rolled: result.raisedFrom, face: result.face });
					}
					if (result.applied) applied = true;
				}
				const after = readPool();
				if (applied) {
					giveBackDice();
					emitDicePoolChanged(
						actor as unknown as CharacterActorLike,
						poolId,
						after.label ?? before.label,
						before.faces,
						after.faces,
					);
				}
				node.result = {
					applied,
					poolLabel: after.label ?? before.label,
					previousCount: before.faces.length,
					newCount: after.faces.length,
					rolledFaces,
					faces: [...after.faces],
				};
				await rollLine(after.label ?? before.label, rolledFaces, raised);
				return;
			}
			if (node.action === 'rollPool') {
				const before = readPool();
				const { applied: ok, raised } = await rollPoolFresh(actor, poolId, {
					suppressChat,
					showDice,
				});
				if (ok) giveBackDice();
				const after = readPool();
				node.result = {
					applied: ok,
					poolLabel: after.label ?? before.label,
					previousCount: before.faces.length,
					newCount: after.faces.length,
					rolledFaces: after.faces,
					faces: [...after.faces],
				};
				if (ok) await rollLine(after.label ?? before.label, after.faces, raised);
				return;
			}
			if (node.action === 'clear') {
				const before = readPool();
				const ok = await setPoolFaces(actor, poolId, []);
				if (ok) giveBackDice();
				node.result = {
					applied: ok,
					poolLabel: before.label,
					previousCount: before.faces.length,
					newCount: 0,
				};
				return;
			}
			if (node.action === 'maximizeDie') {
				const before = readPool();
				const res = await maximizePoolDie(actor, poolId, count > 0 ? count : 1);
				if (res.changed) giveBackDice();
				const after = readPool();
				node.result = {
					applied: res.changed,
					...(res.changed ? {} : { skipReason: res.reason }),
					poolLabel: after.label ?? before.label,
					previousCount: before.faces.length,
					newCount: after.faces.length,
					faces: [...after.faces],
				};
				return;
			}
			node.result = { applied: false, skipReason: 'invalidAction' };
			return;
		}

		if (node.poolType === 'charge') {
			const readChargePool = (): { label?: string; current: number } => {
				const pool = chargePoolById(actor, poolId);
				return { label: pool?.label, current: pool?.current ?? 0 };
			};

			// The pool as `adjustPool` reads it, to put back when the use fails.
			const chargesBefore = chargePoolById(actor, poolId)?.current;
			const giveBackCharges = () => {
				if (chargesBefore !== undefined) {
					receipt.add(() => adjustPool(actor, poolId, 'set', chargesBefore));
				}
			};

			if (node.action === 'fillCount') {
				const before = readChargePool();
				const ok = await adjustPool(actor, poolId, 'add', count);
				if (ok) giveBackCharges();
				const after = readChargePool();
				node.result = {
					applied: ok,
					poolLabel: after.label ?? before.label,
					previousCount: before.current,
					newCount: after.current,
				};
				return;
			}
			if (node.action === 'clear') {
				const before = readChargePool();
				const ok = await adjustPool(actor, poolId, 'set', 0);
				if (ok) giveBackCharges();
				node.result = {
					applied: ok,
					poolLabel: before.label,
					previousCount: before.current,
					newCount: 0,
				};
				return;
			}
			node.result = { applied: false, skipReason: 'invalidAction' };
			return;
		}

		node.result = { applied: false, skipReason: 'invalidAction' };
	}

	/**
	 * Adds bonus dice to a healing formula based on the healing bonus.
	 * For example, if formula is "2d4+4" and bonus is 1, returns "3d4+4"
	 *
	 * Note: Uses a non-global regex, so only the first dice group is modified.
	 * For formulas like "2d4+1d6", only the first group becomes "3d4+1d6".
	 * This is intentional for healing potions which typically have a single dice pool.
	 */
	#applyHealingBonus(formula: string, bonusDice: number): string {
		// Match dice notation like "2d4", "3d6", etc. (first occurrence only)
		const diceMatch = formula.match(/(\d*)d(\d+)/);
		if (!diceMatch) return formula;

		const currentCount = parseInt(diceMatch[1] || '1', 10);
		const diceSize = diceMatch[2];
		const newCount = currentCount + bonusDice;

		return formula.replace(/(\d*)d(\d+)/, `${newCount}d${diceSize}`);
	}

	/**
	 * Resolves the dialog data for the activation, showing a configuration
	 * dialog when one is required.
	 *
	 * @param rollOptions - The roll options to use as dialog defaults.
	 * @returns The resolved dialog data, or null if the dialog was cancelled.
	 */
	async #resolveDialogData(
		rollOptions: ItemActivationManager.RollOptions,
		actorTransformQuestions: ActorTransformQuestion[],
	): Promise<ItemActivationManager.DialogData | null> {
		const options = this.#options;
		// The amount of a variable Spend or Sacrifice cost is the player's pick, even on a fast forward.
		const asksResourceAmount = this.#resourceCosts.some((cost) => cost.spend.mode === 'variable');
		const { question } = options;
		const effectChoices = options.effectChoice === undefined ? this.#effectChoices() : null;

		if (options.fastForward && !asksResourceAmount && !question) {
			// No window opens here, and a pinned tier that lands on a list of
			// enhancements has no default: the pick belongs to the player. Refuse
			// unless the caller named one, as an unofferable variable spend does.
			if (effectChoices) {
				this.#refuseWithoutEffectChoice();
				return null;
			}

			const namedChoice = options.upcastChoiceIndex ?? options.upcast?.choiceIndex;
			if (this.#hasPinnedUpcastChoice() && namedChoice === undefined) {
				ui.notifications?.error(
					game.i18n.format(CONFIG.NIMBLE.spellNotifications.pinnedUpcastChoice, {
						item: this.#item.name ?? '',
					}),
				);
				return null;
			}

			return {
				rollMode: rollOptions.rollMode,
				rollFormula: options.rollFormula,
				primaryDieValue: options.primaryDieValue,
				primaryDieModifier: options.primaryDieModifier,
				rollHidden: options.rollHidden,
				conditionalDamages: options.conditionalDamages,
				...(options.upcast ? { upcast: options.upcast } : {}),
			};
		}

		// Check if there are damage or healing effects that require rolling
		const effects = this.#activation?.effects ?? [];
		const hasRolls = flattenEffectsTree(effects).some(
			(node) => node.type === 'damage' || node.type === 'healing',
		);

		// Check if this is a spell (for upcast dialog)
		const isSpell = this.#item.type === 'spell';

		// The charge quote refuses this too, but it runs after the dialog, and
		// the dialog is what a duplicate pool breaks: it renders one prompt per
		// pool, so two would collide. Refuse before opening it.
		const conflict = this.#findConflictingVariableSpend();
		if (conflict) {
			ui.notifications?.error(
				game.i18n.format('NIMBLE.charges.notifications.conflictingConsumers', {
					item: this.#item.name ?? '',
					pool: conflict,
				}),
			);
			return null;
		}

		// Same reason: the dialog would render no prompt for a spend it cannot
		// offer, so the player would fill in a blank window and roll before the
		// gate refused the use.
		const unofferable = this.#findUnofferableVariableSpend();
		if (unofferable) {
			ui.notifications?.error(
				game.i18n.format('NIMBLE.charges.notifications.unofferableSpend', {
					item: this.#item.name ?? '',
					pool: unofferable,
				}),
			);
			return null;
		}

		// A variable charge or resource spend has no sensible default — the amount is the
		// player's input — so an item that asks for one always gets the dialog.
		// The same holds for the enhancement a pinned upcast picks from a list.
		const mustPrompt =
			this.#hasVariableChargeSpend() ||
			this.#hasPinnedUpcastChoice() ||
			asksResourceAmount ||
			!!effectChoices ||
			!!question;

		if (!hasRolls && !isSpell && !mustPrompt && !this.#offersFreeUse()) {
			// No rolls needed, use default
			return this.#getDefaultDialogData(rollOptions);
		}

		// Holding Alt inverts the item's default dialog behavior
		let altPressed = false;
		const unsubscribe = keyPressStore.subscribe((state) => {
			altPressed = state.alt;
		});
		unsubscribe();

		const skipDialog = !mustPrompt && (this.#activation?.skipRollDialog ? !altPressed : altPressed);

		if (skipDialog) {
			return this.#getDefaultDialogData(rollOptions);
		}

		// Use spell dialog for spells, regular dialog for others
		const DialogClass = isSpell
			? dependencies.SpellUpcastDialog
			: dependencies.ItemActivationConfigDialog;

		const dialog = new DialogClass(
			this.#actor,
			this.#item,
			`Activate ${userItemName(this.#item)}`,
			{
				...rollOptions,
				pinnedCastTier: this.#pinnedCastTier,
				spellCost: this.#spellCost,
				resourceCosts: this.#resourceCosts,
				useOptionGroups: this.#useOptionGroups,
				manaCostChange: this.#tierManaCostChange,
				highestTier: this.#free?.highestTier,
				...this.#castTierOptions,
				actorTransformQuestions,
				...(effectChoices ? { effectChoices } : {}),
				...(this.summon?.upcastSteps ? { preparedEffects: this.#activation.effects } : {}),
				...(this.#options.confirmedShortfalls
					? { confirmedShortfalls: this.#options.confirmedShortfalls }
					: {}),
				...(this.#free?.of.includes('uses') ? { freeOfUses: true } : {}),
				...(question
					? {
							lead: question.lead,
							leadIcon: question.leadIcon,
							note: question.note,
							cancelLabel: question.cancelLabel,
							namesSpend: question.namesSpend,
						}
					: {}),
			},
		);
		if (question?.signal?.aborted) return null;
		const closeUnanswered = () => void dialog.close();
		question?.signal?.addEventListener('abort', closeUnanswered, { once: true });
		await dialog.render(true);
		const result = await dialog.promise;
		question?.signal?.removeEventListener('abort', closeUnanswered);
		if (result) return result;

		// If dialog is cancelled, don't roll
		return null;
	}

	/**
	 * The root steps the player picks one of, or null when this use asks for no such pick: the
	 * activation is not Choose one effect, or its tree has a single root.
	 */
	#effectChoices(): EffectChoice[] | null {
		if (this.#activation?.chooseOne !== true) return null;
		const choices = rootEffectChoices(
			(this.#activation.effects ?? []) as EffectNode[],
			(this.#actor as { getRollData?(): Record<string, unknown> } | null)?.getRollData?.(),
			(pool, node) => {
				if (this.#free?.of.includes('uses')) return undefined;
				if (pool.source === 'charge') {
					if (!isResourceSpendingAutomationEnabled()) return undefined;
					const entry = getPools(this.#actor).find(
						(charge) => charge.identifier === pool.identifier,
					);
					return entry
						? {
								remaining: entry.current,
								max: entry.max,
								unit: node.type === 'healing' ? 'heal' : node.type === 'damage' ? 'attack' : 'use',
							}
						: { remaining: 0, max: 0 };
				}
				if (this.summon && !this.summon.usePools) return null;
				const entry = this.summon?.usePools?.find((use) => use.identifier === pool.identifier);
				return entry
					? { remaining: entry.remaining, max: entry.max, unit: entry.unit }
					: { remaining: 0, max: 0 };
			},
		);
		return choices.length > 1 ? choices : null;
	}

	/**
	 * Cuts the tree down to the alternative the player picked, so only it rolls and only it
	 * reaches the card. False refuses the use: the pick is there to make and nothing made it.
	 */
	#keepChosenEffect(dialogData: ItemActivationManager.DialogData): boolean {
		const choices = this.#effectChoices();
		if (!choices) return true;

		const chosen = dialogData.effectChoice ?? this.#options.effectChoice;
		const picked = choices.find((choice) => choice.id === chosen);
		if (!picked) {
			this.#refuseWithoutEffectChoice();
			return false;
		}

		this.#activation.effects = keepChosenEffect(
			(this.#activation.effects ?? []) as EffectNode[],
			picked.id,
		);
		return true;
	}

	#refuseWithoutEffectChoice(): void {
		ui.notifications?.error(
			game.i18n.format('NIMBLE.activation.effectChoice.required', {
				item: this.#item.name ?? '',
			}),
		);
	}

	/** The pool this item asks to spend a chosen amount from twice, if any. */
	#findConflictingVariableSpend(): string | null {
		const actor = this.#actor;
		if (actor?.type !== 'character') return null;

		const [conflict] = findConflictingVariablePools(
			actor as unknown as CharacterActorLike,
			this.#item as unknown as RuleBackedItem,
		);
		return conflict?.poolIdentifier ?? null;
	}

	/** The first pool whose player-chosen spend cannot be offered, if any. */
	#findUnofferableVariableSpend(): string | null {
		const actor = this.#actor;
		if (actor?.type !== 'character') return null;

		const [unofferable] = findUnofferableVariableSpends(
			actor as unknown as CharacterActorLike,
			this.#item as unknown as RuleBackedItem,
		);
		return unofferable?.poolLabel ?? null;
	}

	/** Whether this item spends a player-chosen number of charges. */
	#hasVariableChargeSpend(): boolean {
		const actor = this.#actor;
		if (actor?.type !== 'character') return false;

		return getChargeConsumers(
			actor as unknown as CharacterActorLike,
			this.#item as unknown as RuleBackedItem,
			{
				includeVariable: true,
			},
		).some((consumer) => consumer.variable);
	}

	/** Whether the roll window of this item has the tick for a use with no charge. */
	#offersFreeUse(): boolean {
		const actor = this.#actor;
		if (actor?.type !== 'character') return false;

		return itemOffersFreeUse(
			actor as unknown as CharacterActorLike,
			this.#item as unknown as RuleBackedItem,
		);
	}

	#warnAboveUnlockedTier(): void {
		ui.notifications?.warn(
			localize(CONFIG.NIMBLE.spellUpcastDialog.warnings.aboveUnlockedTier, {
				maxTier: String(this.#actor?.system?.resources?.highestUnlockedSpellTier ?? 0),
			}),
		);
	}

	/** Whether the spell casts at a tier above the highest the caster may cast it at. */
	#castsAboveUnlockedTier(): boolean {
		if (this.#item.type !== 'spell' || !this.#actor) return false;
		const unlocked = highestCastTier(this.#actor, this.#item as never, this.#castTierOptions);
		if (unlocked === null) return false;
		const tier = this.#upcast?.manaSpent ?? (this.#item.system as { tier?: number }).tier ?? 0;
		return tier > 0 && tier > unlocked;
	}

	/** A free use free of the unlocked tier casts the spell above it. Its upcast still stops there. */
	get #castTierOptions(): CastTierOptions {
		return this.#free?.of.includes('unlockedTier') ? { ignoresUnlockedTier: true } : {};
	}

	/** A use free of mana that opens the cast window: only its upcast above the base tier costs mana. */
	#freeUpcastPaysAbove(): boolean {
		return !!this.#free?.of.includes('mana') && this.#free.upcast === true;
	}

	/** A use free of mana with no cast window: the whole cast, at any tier, is free. */
	#wholeCastFree(): boolean {
		return !!this.#free?.of.includes('mana') && this.#free.upcast !== true;
	}

	/** The change to the mana of the resolved cost, which already leaves out the tier a grant pays. */
	#castManaCostChange(): number {
		const ruled = withGrantManaCostChange(
			this.#actor as never,
			this.#item as never,
			spellManaCostChange(this.#actor as never, this.#item as never),
		);
		if (!this.#freeUpcastPaysAbove()) return ruled;
		const spell = this.#item as unknown as SpellLike;
		const freeTier =
			this.#free?.highestTier ??
			resolveEffectiveCastTier(spell, this.#pinnedCastTier) ??
			spell.system?.tier ??
			0;
		return ruled - Math.max(0, freeTier - this.#grantPaidTier);
	}

	get #grantPaidTier(): number {
		return this.#actor ? grantPaidTier(this.#actor, this.#item as never) : 0;
	}

	/** The change to the mana each tier costs, as the cast window and the upcast bound count it. */
	get #tierManaCostChange(): number {
		return this.#manaCostChange - this.#grantPaidTier;
	}

	/** Whether a pinned cast tier would pick an upcast enhancement on the player's behalf. */
	#hasPinnedUpcastChoice(): boolean {
		if (this.#item.type !== 'spell') return false;
		const synthesized = synthesizePinnedUpcast(
			this.#item as unknown as SpellLike,
			this.#pinnedCastTier,
		);
		return synthesized?.choiceIndex !== undefined;
	}

	/**
	 * Creates default dialog data when skipping the activation dialog.
	 *
	 * @param options - The roll options to use as defaults.
	 * @returns Default dialog data based on the provided options.
	 */
	#getDefaultDialogData(
		options: ItemActivationManager.RollOptions,
	): ItemActivationManager.DialogData {
		return {
			...options,
		};
	}

	/**
	 * Resolves the target's target-namespace domain for targetCondition
	 * evaluation. Returns only `target:*` tags to prevent `self:*` tags from leaking
	 * into target predicate evaluation. With two or more targets there is none, so
	 * a bonus gated by targetCondition does not apply.
	 */
	#getSoleTargetDomain(): Set<string> | undefined {
		const targetActor = this.#getSoleTargetToken(this.#targets)?.actor as
			| ({ getTargetDomain?: () => Set<string> } & { uuid?: string })
			| null
			| undefined;
		if (!targetActor) return undefined;

		// Combines the target's own `target:*` tags with the relational
		// `target:<flagKey>` tags (e.g. `target:quarry`) this attacker has placed on it,
		// so toggle-effect predicates resolve only for the marking actor. Shared with the
		// activation dialog's dialog-open snapshot via buildTargetDomain.
		const attacker = this.#actor as object as
			| { getFlag(scope: string, key: string): unknown }
			| null
			| undefined;
		return buildTargetDomain(attacker, targetActor, this.#getAttackDelivery());
	}

	/** The targeted token when there is exactly one, matching #getSoleTargetDomain. */
	#getSoleTargetToken(targets: Token.Implementation[]): Token.Implementation | null {
		return soleTarget(targets, {
			firstDecides: this.#isSingleTargetAttack(),
		}) as Token.Implementation | null;
	}

	/**
	 * The conditions that change an attack with no roll window: every line that
	 * starts on. An area has no target conditions (Core:1403).
	 */
	#conditionsWithNoWindow(area: boolean, targets: Token.Implementation[]): ConditionRollMode[] {
		const properties = (this.#item.system as { properties?: { selected?: string[] } }).properties;
		return conditionRollModes({
			kind: 'attack',
			roller: this.#actor,
			target: area ? null : (this.#getSoleTargetToken(targets)?.actor ?? null),
			delivery: conditionDelivery(
				this.#activation,
				properties?.selected ?? [],
				this.#actor,
				this.#item,
			),
		}).filter((line) => line.on);
	}

	/** The item's extra targets do not make the attack a Multi-target Attack. */
	#isSingleTargetAttack(): boolean {
		return (
			this.#activation?.targets?.singleTargetAttack === true ||
			(this.#options.sharedTargets ?? 0) > 1 ||
			(this.#diceShares?.length ?? 0) > 1
		);
	}

	/**
	 * Gets the domain set for modifier lookup.
	 *
	 * @returns A set of domain strings applicable to this item activation.
	 */
	#getItemDomain(): Set<string> {
		const domain = new Set<string>();

		return domain;
	}
}

namespace ItemActivationManager {
	/**
	 * Options for configuring item activation behavior.
	 */
	export interface ActivationOptions {
		/** The active cast selected on Companions when several creatures share a rule. */
		summonId?: string;
		confirmedShortfalls?: readonly import('#utils/chargePool/types.js').ChargeShortfall[];
		/** Whether to execute the item's custom macro after activation. */
		executeMacro?: boolean;
		/** Skip dialogs and use provided/default values directly. */
		fastForward?: boolean;
		/** The roll takes out disadvantage and keeps advantage. */
		ignoreDisadvantage?: boolean;
		/** The name of what makes this attack unable to miss. */
		grantedCannotMiss?: string;
		/** The name of what makes this attack a crit. */
		grantedCrit?: string;
		/**
		 * The upcast enhancement to apply, by index, for a caller that skips the
		 * dialog. A pinned cast tier that reaches a list of enhancements is
		 * refused without it, so nothing picks one on the player's behalf.
		 */
		upcastChoiceIndex?: number;
		/**
		 * The root step of a Choose one effect activation to use, by node id, for a caller that
		 * skips the dialog. The use is refused without it, so nothing picks one for the player.
		 */
		effectChoice?: string;
		/** Roll mode: positive for advantage, negative for disadvantage, 0 for normal. */
		rollMode?: number;
		/** Which attack of the turn this is, when `rollMode` starts with Rushed Attack disadvantage. */
		rushedAttack?: number;
		/** The attack takes no Rushed Attack disadvantage; it still counts as an attack of the turn. */
		ignoresRushed?: boolean;
		/** The attack is an opportunity attack. The caller sets its disadvantage in `rollMode`. */
		opportunityAttack?: boolean;
		/** Up to this many targets share one attack: one roll, each target's armor, miss and crit as normal. */
		sharedTargets?: number;
		/** False for a use inside another use, such as a free copy: it is not an attack of the turn. */
		countsAsAttack?: boolean;
		/** The actions that this use spends; the roll window says so. */
		spendsActions?: number;
		/**
		 * Optional list of advantage/disadvantage source contributions. When
		 * provided, the manager sums them into a net rollMode (advantage and
		 * disadvantage cancel 1-for-1). Single-source callers can keep using
		 * `rollMode`.
		 */
		rollModeSources?: number[];
		/** How the roll should be displayed (public, private, blind, self). */
		visibilityMode?: string;
		/** Override formula for the damage roll. */
		rollFormula?: string;
		/**
		 * Numbers added to the roll data for this use only. A formula reads them as
		 * `@` references. They replace a same-named value from the actor.
		 */
		rollData?: Record<string, number>;
		offerCheck?: OfferCheck;
		offerCheckRoll?: NimbleRoll;
		/** Predetermined value for the primary damage die. */
		primaryDieValue?: number;
		/** The tick for 1 less mana. */
		lessMana?: boolean;
		/** The item this attack is made through, such as the feature that grants it. */
		originUuid?: string;
		/** A free attack from a card line: the roll window and the card say so. */
		grantedFree?: boolean;
		/** Modifier to apply to the primary die roll. */
		primaryDieModifier?: string;
		/** Whether to hide the roll from other players. */
		rollHidden?: boolean;
		/** Typed conditional-bonus damage to roll as its own effect (see DialogData). */
		conditionalDamages?: ConditionalDamage[];
		/** A use that a rule gives for free. */
		free?: FreeUse;
		/** The items whose Use an Item steps led to this use, by uuid. A step that comes back to one stops. */
		useChain?: string[];
		/** Runs when the use happened: its card, or its line on another card, is posted. */
		onUsed?: () => void;
		/**
		 * The use answers a question, such as a drop to 0 HP. The roll window always opens, with
		 * `lead` (and its `leadIcon`) at its top, `note` under its fields and `cancelLabel` on its Cancel
		 * button. With `namesSpend`, the roll button names the Hit Dice the use spends. When `signal`
		 * aborts, the window closes, and a use that has not spent yet stops.
		 */
		question?: {
			lead: string;
			leadIcon?: string;
			note?: string;
			cancelLabel: string;
			namesSpend?: boolean;
			signal?: AbortSignal;
		};
		/** The tier to cast a spell at, for a caller that skips the dialog. */
		upcast?: DialogData['upcast'];
		/**
		 * Asks whether the use may go ahead with the actions it costs after the options chosen in
		 * its dialog. False stops the use.
		 */
		confirmActions?: (changes: readonly ActionCostChange[]) => Promise<boolean>;
		/** The attack card this use answers, as a reaction from the Defend window does. */
		answersCardId?: string;
	}

	/** What the choice step of a use settled: all that the item reads to finish the use. */
	export interface UseChoices {
		/** The activation after the weapon pick, the upcast and the divided dice. The rolls change it further. */
		activation: any;
		/** The tokens the use targets, as they were when its window closed. */
		targets: Token.Implementation[];
		free: FreeUse | null;
		/** The player ticked a use with no charge. */
		freeUse: boolean;
		/** The weapon an ability attacks with, or the Unarmed Strike choice. */
		weaponUuid: string | null;
		/** The feature that caused the attack. */
		origin: AttackOrigin;
		/** What the use uses besides its item: the weapon, a dual wield's other weapon, the items of the options. */
		alsoUsed: UsedItemOrStrike[];
		costs: {
			/** The Spend or Sacrifice costs, and the costs of the options turned on. */
			resources: ResourceCost[];
			/** The pools whose uses the options spend, one use each. */
			pools: PoolUse[];
			/** What the cast costs, for a spell. */
			spell: ResolvedSpellCost | null;
		};
		/** What the options chosen change in the action cost. */
		actionCostChanges: readonly ActionCostChange[];
		/** The lines the options put on the card. */
		optionNotes: string[];
		/** The name of the option that posts a free copy of the cast, or ''. */
		freeCopy: string;
		/** An option puts the caster in the targets of the card. */
		casterTarget: CasterTarget;
		upcast: UpcastResult | null;
		/** The mana the cast spends on the spell, after free casts, less mana and mana cuts. */
		castManaSpent: number;
		/** The player ticked 1 less mana: the cast invokes Chaos. */
		invokesChaos: boolean;
	}

	/** What a free use does not spend or check. `action` is part of it unless `spendsAction`. */
	export type FreeOf = FreeUseOf;

	export interface FreeUse extends FreeUseCause {
		of: FreeOf[];
		/** The line the card shows for it. */
		reason: FreeUseReason;
		/** The card that holds the use as an Inline Use, or the use it is one line of. */
		host?: FreeUseHost;
		/** The line on the host card whose button made the use: it heads the Inline Use. */
		lineId?: string;
		/** The use opens its window, so a spell can be upcast. */
		upcast?: boolean;
		/** The use still spends its actions. */
		spendsAction?: boolean;
		/** The use is a reaction: its line and tag say Reaction. */
		reaction?: boolean;
		/** The actions the use spends, in place of the item's action cost. */
		actionCost?: number;
		/** The use keeps the targets of the user, as a use from a button does. */
		aimed?: boolean;
		/** The charge pool that pays 1 charge when the item is used. */
		chargePool?: string;
		/** The use gives no temp HP. */
		noTempHp?: boolean;
		/** No upcast above this tier, and free of mana, no tier up to it costs mana. */
		highestTier?: number;
		/** The roll mode the use starts with. */
		rollMode?: number;
		/** The tokens the use targets, by uuid, in place of the user's targets. */
		targets?: string[];
		/** The damage of this use is multiplied by it. */
		damageMultiplier?: number;
	}

	/**
	 * Resolved roll options used as dialog defaults.
	 */
	export interface RollOptions {
		/** Domain tags describing the item being activated. */
		domain: Set<string>;
		/** Whether to execute the item's custom macro after activation. */
		executeMacro: boolean;
		/** Roll mode: positive for advantage, negative for disadvantage, 0 for normal. */
		rollMode: number;
	}

	/**
	 * Data returned from the activation configuration dialog.
	 */
	export interface DialogData {
		/** The tick of a damage multiplier. False when the player took it off. */
		damageMultiplier?: boolean;
		/** The tick for dual wielding. */
		dualWield?: DualWieldChoice;
		/** The tick for a use with no charge. */
		freeUse?: boolean;
		/** The tick for 1 less mana. */
		lessMana?: boolean;
		/** Roll mode selected in the dialog, without the condition ticks. */
		rollMode: number | undefined;
		/** The condition ticks that were on. None means the dialog had none to show. */
		conditionRollModes?: ConditionRollMode[];
		/** Modified roll formula from the dialog. */
		rollFormula?: string;
		/** Primary die value if predetermined. */
		primaryDieValue?: number;
		/** Modifier for the primary die. */
		primaryDieModifier?: string;
		/** The root step the player picked of a Choose one effect activation, by node id. */
		effectChoice?: string;
		/** Upcast configuration for spells. */
		upcast?: {
			/** Amount of mana to spend on upcasting. */
			manaToSpend: number;
			/** Index of the upcast choice selected. */
			choiceIndex?: number;
		};
		/** Whether to hide the roll. */
		rollHidden?: boolean;
		/** The Max Damage tick the player picked. */
		maxDamage?: MaxDamageChoice | null;
		/** False when the player unticked a kept amount; with Feature Effects off, true when ticked. */
		keptAmount?: boolean;
		/** With Feature Effects off, the keys of the Held Changes the player ticked. */
		heldChosen?: string[];
		/** The weapon an ability attacks with. */
		weaponUuid?: string;
		/** How the player divided the dice of the attack among its targets. */
		diceShares?: DiceShare[];
		/**
		 * Dice the player chose to spend from rolled dice pools (Fury, Judgment, etc).
		 * The dialog already appended the bonus to rollFormula; this list is used to
		 * persist the consumption back onto the pool after the damage roll succeeds.
		 */
		consumedPoolDice?: Array<{ poolId: string; faceIndex: number }>;
		/**
		 * Charges the player chose to spend from charge pools (Combat Dice, Mana
		 * Dice, etc). The dialog already appended `+Nd<size>[Label]` to rollFormula
		 * so the dice roll as part of the damage roll; this list decrements the
		 * pool's current count after the roll succeeds.
		 */
		consumedChargePools?: Array<{ poolId: string; count: number }>;
		/**
		 * Charges spent by this item's variable charge consumers, per pool. Their
		 * total is what the item's own effect formulas read as `@spent`, which is
		 * how an activation whose effect *is* the amount spent gets at the
		 * player's choice.
		 */
		consumedVariableCharges?: Array<{ poolId: string; count: number }>;
		/**
		 * The amounts the player chose for the item's variable Spend or Sacrifice costs, keyed by
		 * the cost's rule id. The formulas read them in `@cost`.
		 */
		resourceAmounts?: Record<string, number>;
		/** The Spell or Attack Options the player turned on. */
		useOptions?: ChosenUseOption[];
		/** The creatures and the features that the player picked for the transformation effects. */
		formCreatures?: ActorTransformCreatureAnswers;
		formFeatures?: ActorTransformFeatureAnswers;
		/**
		 * Typed damage from conditional-bonus choices (e.g. a marked-target rule that
		 * grants a specific damage type). Each becomes its own damage effect so the
		 * chosen type applies, rather than being folded into the primary roll's type.
		 * Untyped conditional damage is already baked into `rollFormula`.
		 */
		conditionalDamages?: ConditionalDamage[];
	}
}

export { ItemActivationManager };
