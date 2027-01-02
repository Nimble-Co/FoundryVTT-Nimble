import { AbilityBonusRule } from '../models/rules/abilityBonus.js';
import { ActionCostRule } from '../models/rules/actionCost.js';
import { ActionDeltaRule } from '../models/rules/actionDelta.js';
import { AdditionalMarkRule } from '../models/rules/additionalMark.js';
import { ApplyConditionRule } from '../models/rules/applyCondition.js';
import { ArmorClassRule } from '../models/rules/armorClass.js';
import { AttackOutcomeRule } from '../models/rules/attackOutcome.js';
import { AttackRollModeRule } from '../models/rules/attackRollMode.js';
import { AuraReachRule } from '../models/rules/auraReach.js';
import { CannotUseRule } from '../models/rules/cannotUse.js';
import { ChangeDieRule } from '../models/rules/changeDie.js';
import { ChangeEffectRule } from '../models/rules/changeEffect.js';
import { ChangeResultRule } from '../models/rules/changeResult.js';
import { ChargeConsumerRule } from '../models/rules/chargeConsumer.js';
import { ChargePoolRule } from '../models/rules/chargePool.js';
import { CombatManaRule } from '../models/rules/combatMana.js';
import { ConcentrationTrackRule } from '../models/rules/concentrationTrack.js';
import { ConditionalBonusRule } from '../models/rules/conditionalBonus.js';
import { ConditionImmunityRule } from '../models/rules/conditionImmunity.js';
import { CountAsMarkedRule } from '../models/rules/countAsMarked.js';
import { CritBackRule } from '../models/rules/critBack.js';
import { CritDiceRule } from '../models/rules/critDice.js';
import { CritDiceSaveRule } from '../models/rules/critDiceSave.js';
import { DamageBackRule } from '../models/rules/damageBack.js';
import { DamageBonusRule } from '../models/rules/damageBonus.js';
import { DamageFormulaChoiceRule } from '../models/rules/damageFormulaChoice.js';
import { DamageMultiplierRule } from '../models/rules/damageMultiplier.js';
import { DamageRecoilRule } from '../models/rules/damageRecoil.js';
import { DamageReductionRule } from '../models/rules/damageReduction.js';
import { DefendOptionRule } from '../models/rules/defendOption.js';
import { DiceConsumerRule } from '../models/rules/diceConsumer.js';
import { DicePoolRule } from '../models/rules/dicePool.js';
import { DieResultEffectRule } from '../models/rules/dieResultEffect.js';
import { DivideDiceRule } from '../models/rules/divideDice.js';
import { DyingActionLimitRule } from '../models/rules/dyingActionLimit.js';
import { EmptyPoolsAtEndRule } from '../models/rules/emptyPoolsAtEnd.js';
import { EscapeDamageRule } from '../models/rules/escapeDamage.js';
import { ExtraTargetsRule } from '../models/rules/extraTargets.js';
import { FieldRestBonusRule } from '../models/rules/fieldRestBonus.js';
import { ForcedMovementDistanceRule } from '../models/rules/forcedMovementDistance.js';
import { FreeAssessRule } from '../models/rules/freeAssess.js';
import { FreeMoveRule } from '../models/rules/freeMove.js';
import { FreeSpellCostRule } from '../models/rules/freeSpellCost.js';
import { GrantActivationRule } from '../models/rules/grantActivation.js';
import { ItemGrantRule } from '../models/rules/grantItem.js';
import { GrantMovementRule } from '../models/rules/grantMovement.js';
import { GrantProficiencyRule } from '../models/rules/grantProficiencies.js';
import { GrantSpellsRule } from '../models/rules/grantSpells.js';
import { GrantTargetBonusRule } from '../models/rules/grantTargetBonus.js';
import { HalfDamageOnKillRule } from '../models/rules/halfDamageOnKill.js';
import { HalveFirstAttackRule } from '../models/rules/halveFirstAttack.js';
import { HealingPotionBonusRule } from '../models/rules/healingPotionBonus.js';
import { HeldRollRule } from '../models/rules/heldRoll.js';
import { HitConditionRule } from '../models/rules/hitCondition.js';
import { HitDiceAdvantageRule } from '../models/rules/hitDiceAdvantage.js';
import { HitDiceHealWoundsRule } from '../models/rules/hitDiceHealWounds.js';
import { HoldOnTargetRule } from '../models/rules/holdOnTarget.js';
import { IncrementHitDiceRule } from '../models/rules/incrementHitDice.js';
import { InitiativeBonusRule } from '../models/rules/initiativeBonus.js';
import { InitiativeHitDiceRule } from '../models/rules/initiativeHitDice.js';
import { InitiativeManaRule } from '../models/rules/initiativeMana.js';
import { InitiativeManaRerollOnesRule } from '../models/rules/initiativeManaRerollOnes.js';
import { InitiativeMessageRule } from '../models/rules/initiativeMessage.js';
import { InitiativeRollModeRule } from '../models/rules/initiativeRollMode.js';
import { KeepAmountRule } from '../models/rules/keepAmount.js';
import { KeepItemRule } from '../models/rules/keepItem.js';
import { MakeCritRule } from '../models/rules/makeCrit.js';
import { MarkTargetRule } from '../models/rules/markTarget.js';
import { MaxActionBonusRule } from '../models/rules/maxActionBonus.js';
import { MaxDamageRule } from '../models/rules/maxDamage.js';
import { MaxHitDiceRule } from '../models/rules/maxHitDice.js';
import { MaxHpBonusRule } from '../models/rules/maxHpBonus.js';
import { MaximizeHitDiceRule } from '../models/rules/maximizeHitDice.js';
import { MaxWoundsRule } from '../models/rules/maxWounds.js';
import { ModifyConsumerRule } from '../models/rules/modifyConsumer.js';
import { ModifyIncomingAttackRule } from '../models/rules/modifyIncomingAttack.js';
import { ModifyPoolRule } from '../models/rules/modifyPool.js';
import { ModifyRerollRule } from '../models/rules/modifyReroll.js';
import { ModifySummonCommandRule } from '../models/rules/modifySummonCommand.js';
import { MoreFeaturesToChooseRule } from '../models/rules/moreFeaturesToChoose.js';
import { MovementTriggerRule } from '../models/rules/movementTrigger.js';
import { NeedsSummonRule } from '../models/rules/needsSummon.js';
import { NoteRule } from '../models/rules/note.js';
import { OfferAttackBonusRule } from '../models/rules/offerAttackBonus.js';
import { OfferToNearbyRule } from '../models/rules/offerToNearby.js';
import { OptionSwapRule } from '../models/rules/optionSwap.js';
import { OptionWindowRule } from '../models/rules/optionWindow.js';
import { PendingWoundRule } from '../models/rules/pendingWound.js';
import { PoolDieToMaxRule } from '../models/rules/poolDieToMax.js';
import { PoolEmptyEffectRule } from '../models/rules/poolEmptyEffect.js';
import { PoolGainMessageRule } from '../models/rules/poolGainMessage.js';
import { PoolMaxBonusRule } from '../models/rules/poolMaxBonus.js';
import { PrimaryDieBonusRule } from '../models/rules/primaryDieBonus.js';
import { ReplaceFeatureRule } from '../models/rules/replaceFeature.js';
import { ReplaceFeatureGroupRule } from '../models/rules/replaceFeatureGroup.js';
import { RerollRule } from '../models/rules/reroll.js';
import { ResourceCostRule } from '../models/rules/resourceCost.js';
import { RicochetRule } from '../models/rules/ricochet.js';
import { SafeRestWoundsRule } from '../models/rules/safeRestWounds.js';
import { SaveOnEventRule } from '../models/rules/saveOnEvent.js';
import { SavingThrowBonusRule } from '../models/rules/savingThrowBonus.js';
import { SavingThrowRollModeRule } from '../models/rules/savingThrowRollMode.js';
import { SituationalRollModeRule } from '../models/rules/situationalRollMode.js';
import { SkillBonusRule } from '../models/rules/skillBonus.js';
import { SkillPointMoveRule } from '../models/rules/skillPointMove.js';
import { SkillRollModeRule } from '../models/rules/skillRollMode.js';
import { SpeedBonusRule } from '../models/rules/speedBonus.js';
import { SpellManaCostRule } from '../models/rules/spellManaCost.js';
import { SummonRule } from '../models/rules/summon.js';
import { TableRollRule } from '../models/rules/tableRoll.js';
import { TableRollOptionsRule } from '../models/rules/tableRollOptions.js';
import { TagsRule } from '../models/rules/tags.js';
import { TurnDamageRule } from '../models/rules/turnDamage.js';
import { UnarmedDamageRule } from '../models/rules/unarmedDamage.js';
import { UseItemFreeRule } from '../models/rules/useItemFree.js';
import { UseOptionRule } from '../models/rules/useOption.js';
import { WouldDropToZeroRule } from '../models/rules/wouldDropToZero.js';
import { WoundImmunityRule } from '../models/rules/woundImmunity.js';
import { ZeroHpAtEndRule } from '../models/rules/zeroHpAtEnd.js';

/** Every rule type and its class. A rule type's label key is `NIMBLE.ruleTypes.<type>`. */
export const RULE_CLASSES = {
	abilityBonus: AbilityBonusRule,
	actionCost: ActionCostRule,
	actionDelta: ActionDeltaRule,
	additionalMark: AdditionalMarkRule,
	applyCondition: ApplyConditionRule,
	armorClass: ArmorClassRule,
	auraReach: AuraReachRule,
	attackOutcome: AttackOutcomeRule,
	attackRollMode: AttackRollModeRule,
	chargeConsumer: ChargeConsumerRule,
	resourceCost: ResourceCostRule,
	changeDie: ChangeDieRule,
	changeEffect: ChangeEffectRule,
	changeResult: ChangeResultRule,
	chargePool: ChargePoolRule,
	combatMana: CombatManaRule,
	concentrationTrack: ConcentrationTrackRule,
	conditionalBonus: ConditionalBonusRule,
	cannotUse: CannotUseRule,
	conditionImmunity: ConditionImmunityRule,
	damageBonus: DamageBonusRule,
	damageFormulaChoice: DamageFormulaChoiceRule,
	damageBack: DamageBackRule,
	damageRecoil: DamageRecoilRule,
	defendOption: DefendOptionRule,
	damageReduction: DamageReductionRule,
	halfDamageOnKill: HalfDamageOnKillRule,
	halveFirstAttack: HalveFirstAttackRule,
	dyingActionLimit: DyingActionLimitRule,
	emptyPoolsAtEnd: EmptyPoolsAtEndRule,
	forcedMovementDistance: ForcedMovementDistanceRule,
	freeMove: FreeMoveRule,
	freeSpellCost: FreeSpellCostRule,
	grantActivation: GrantActivationRule,
	grantTargetBonus: GrantTargetBonusRule,
	grantMovement: GrantMovementRule,
	diceConsumer: DiceConsumerRule,
	dicePool: DicePoolRule,
	grantItem: ItemGrantRule,
	keepItem: KeepItemRule,
	replaceFeature: ReplaceFeatureRule,
	replaceFeatureGroup: ReplaceFeatureGroupRule,
	grantProficiency: GrantProficiencyRule,
	grantSpells: GrantSpellsRule,
	fieldRestBonus: FieldRestBonusRule,
	healingPotionBonus: HealingPotionBonusRule,
	hitDiceAdvantage: HitDiceAdvantageRule,
	hitDiceHealWounds: HitDiceHealWoundsRule,
	incrementHitDice: IncrementHitDiceRule,
	initiativeBonus: InitiativeBonusRule,
	initiativeMessage: InitiativeMessageRule,
	initiativeRollMode: InitiativeRollModeRule,
	optionWindow: OptionWindowRule,
	damageMultiplier: DamageMultiplierRule,
	heldRoll: HeldRollRule,
	countAsMarked: CountAsMarkedRule,
	poolEmptyEffect: PoolEmptyEffectRule,
	dieResultEffect: DieResultEffectRule,
	holdOnTarget: HoldOnTargetRule,
	keepAmount: KeepAmountRule,
	moreFeaturesToChoose: MoreFeaturesToChooseRule,
	makeCrit: MakeCritRule,
	maxDamage: MaxDamageRule,
	maxActionBonus: MaxActionBonusRule,
	critDice: CritDiceRule,
	critDiceSave: CritDiceSaveRule,
	saveOnEvent: SaveOnEventRule,
	escapeDamage: EscapeDamageRule,
	extraTargets: ExtraTargetsRule,
	divideDice: DivideDiceRule,
	ricochet: RicochetRule,
	critBack: CritBackRule,
	freeAssess: FreeAssessRule,
	hitCondition: HitConditionRule,
	offerAttackBonus: OfferAttackBonusRule,
	offerToNearby: OfferToNearbyRule,
	poolDieToMax: PoolDieToMaxRule,
	tableRoll: TableRollRule,
	tableRollOptions: TableRollOptionsRule,
	initiativeHitDice: InitiativeHitDiceRule,
	initiativeMana: InitiativeManaRule,
	initiativeManaRerollOnes: InitiativeManaRerollOnesRule,
	maxHitDice: MaxHitDiceRule,
	maxHpBonus: MaxHpBonusRule,
	markTarget: MarkTargetRule,
	maximizeHitDice: MaximizeHitDiceRule,
	maxWounds: MaxWoundsRule,
	modifyIncomingAttack: ModifyIncomingAttackRule,
	modifyConsumer: ModifyConsumerRule,
	modifyPool: ModifyPoolRule,
	modifySummonCommand: ModifySummonCommandRule,
	modifyReroll: ModifyRerollRule,
	movementTrigger: MovementTriggerRule,
	needsSummon: NeedsSummonRule,
	note: NoteRule,
	optionSwap: OptionSwapRule,
	poolGainMessage: PoolGainMessageRule,
	poolMaxBonus: PoolMaxBonusRule,
	primaryDieBonus: PrimaryDieBonusRule,
	reroll: RerollRule,
	savingThrowBonus: SavingThrowBonusRule,
	savingThrowRollMode: SavingThrowRollModeRule,
	situationalRollMode: SituationalRollModeRule,
	skillBonus: SkillBonusRule,
	skillPointMove: SkillPointMoveRule,
	skillRollMode: SkillRollModeRule,
	speedBonus: SpeedBonusRule,
	spellManaCost: SpellManaCostRule,
	summon: SummonRule,
	tags: TagsRule,
	turnDamage: TurnDamageRule,
	useItemFree: UseItemFreeRule,
	useOption: UseOptionRule,
	unarmedDamage: UnarmedDamageRule,
	pendingWound: PendingWoundRule,
	safeRestWounds: SafeRestWoundsRule,
	wouldDropToZero: WouldDropToZeroRule,
	woundImmunity: WoundImmunityRule,
	zeroHpAtEnd: ZeroHpAtEndRule,
} as const;
