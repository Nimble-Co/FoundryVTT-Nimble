import './support/installSupportLog.js';
import registerActionEconomySystemHooks from './hooks/actionEconomySystem.js';
import { registerActorTransformationHooks } from './hooks/actorTransformationHooks.js';
import { registerActorTransformEntryPoints } from './hooks/actorTransformEntryPoints.js';
import { registerActorTransformInActorsSidebar } from './hooks/actorTransformInActorsSidebar.js';
import registerAnchoredCompanionTokens from './hooks/anchoredCompanionTokens.js';
import { registerAttackMissHooks } from './hooks/attackMiss.js';
import { handleAutomaticConditionApplication } from './hooks/automaticConditions.js';
import { registerBankedDamageReductionExpiryHooks } from './hooks/bankedDamageReductionExpiry.js';
import canvasInit from './hooks/canvasInit.js';
import registerChangeEffectOnCreateHooks from './hooks/changeEffectOnCreate.js';
import { registerChaosOnCritHooks } from './hooks/chaosOnCrit.js';
import { registerChaosOnUseHooks } from './hooks/chaosOnUse.js';
import { registerChaosWhisperHooks } from './hooks/chaosWhisper.js';
import { registerBloodiedTriggerHooks } from './hooks/chargePoolTriggers/bloodiedTrigger.js';
import { registerHealedTriggerHooks } from './hooks/chargePoolTriggers/healedTrigger.js';
import { registerInitiativeTriggerHooks } from './hooks/chargePoolTriggers/initiativeTrigger.js';
import { registerKillTriggerHooks } from './hooks/chargePoolTriggers/killTrigger.js';
import { registerTurnTriggerHooks } from './hooks/chargePoolTriggers/turnTrigger.js';
import { registerWoundTriggerHooks } from './hooks/chargePoolTriggers/woundTrigger.js';
import registerChargeSystemHooks from './hooks/chargeSystem.js';
import registerCombatantDefeatSync from './hooks/combatantHooks/combatantDefeatSync.js';
import registerCombatantHealthStateSync from './hooks/combatantHooks/combatantHealthStateSync.js';
import registerDyingActionLimitSync from './hooks/combatantHooks/dyingActionLimitSync.js';
import registerPendingActionDeltaFold from './hooks/combatantHooks/pendingActionDeltaFold.js';
import registerTokenCombatantSync from './hooks/combatantHooks/tokenCombatantSync.js';
import { conditionImmunityGuard } from './hooks/conditionImmunityGuard.js';
import { registerCritDiceSaveHooks } from './hooks/critDiceSave.js';
import { registerDamageBackOnAttackHooks } from './hooks/damageBackOnAttack.js';
import registerDeleteItemOriginEffectsHooks from './hooks/deleteItemOriginEffects.js';
import { registerDemandControlHooks } from './hooks/demandControlOnUse.js';
import registerDicePoolSystemHooks from './hooks/dicePoolSystem.js';
import { registerAttackedTriggerHooks } from './hooks/dicePoolTriggers/attackedTrigger.js';
import { registerEncounterEndTriggerHooks } from './hooks/dicePoolTriggers/encounterEndTrigger.js';
import { registerPoolDieToMaxTriggerHooks } from './hooks/dicePoolTriggers/poolDieToMaxTrigger.js';
import { registerDicePoolTurnTriggerHooks } from './hooks/dicePoolTriggers/turnTrigger.js';
import { registerDieResultEffectHooks } from './hooks/dieResultEffects.js';
import { registerDiscardedCritTriggerHooks } from './hooks/discardedCritTriggers.js';
import registerEmptyPoolsAtEndHooks from './hooks/emptyPoolsAtEnd.js';
import { registerFirstAttackHalveHooks } from './hooks/firstAttackHalve.js';
import { registerFreeAssessHooks } from './hooks/freeAssessOnUse.js';
import registerGrantedSpellHooks from './hooks/grantedSpells.js';
import { registerHoldOnTargetHooks } from './hooks/holdOnTargetOnUse.js';
import { hotbarDrop as onHotbarDrop } from './hooks/hotBarDrop.js';
import i18nInit from './hooks/i18nInit.js';
import init from './hooks/init.js';
import registerKeptItemHooks from './hooks/keptItems.js';
import registerLastsUntilHooks from './hooks/lastsUntilHooks.js';
import registerManaSeedingHooks from './hooks/manaSeeding.js';
import registerMinionGroupTokenActions from './hooks/minionGroupTokenActions.js';
import registerMinionGroupTokenBadges from './hooks/minionGroupTokenBadges.js';
import registerMovementHistoryRefresh from './hooks/movementHistoryRefresh.js';
import { registerArmedMovementOfferIndex } from './hooks/movementOffers.js';
import { registerPoolEmptyEffectHooks } from './hooks/poolEmptyEffects.js';
import { registerPoolGainMessageHooks } from './hooks/poolGainMessage.js';
import ready from './hooks/ready.js';
import registerSheets from './hooks/registerSheets.js';
import renderChatMessageHTML from './hooks/renderChatMessage.js';
import renderCompendium from './hooks/renderCompendium.js';
import renderNimbleTokenHUD from './hooks/renderNimbleTokenHUD.js';
import registerRuleEventDispatch from './hooks/ruleEventDispatch.js';
import { registerSaveResolvedHooks } from './hooks/saveResolved.js';
import { registerSaveRunHooks } from './hooks/saveRunsOnSave.js';
import { registerSaverStepsHooks } from './hooks/saverStepsOnSave.js';
import { registerSelfEffectsOnUseHooks } from './hooks/selfEffectsOnUse.js';
import setup from './hooks/setup.js';
import registerSummonLifetimeHooks from './hooks/summonLifetimeHooks.js';
import registerTeleportStreakHooks from './hooks/teleportStreakHooks.js';
import { registerTemporaryHitDiceExpiryHooks } from './hooks/temporaryHitDiceExpiry.js';
import registerModuleIntegrations from './integrations/index.js';
import { runDevFlagRebrandPreInit } from './migration/devFlagRebrand.js';
import { registerCustomConditionSettings } from './settings/registerCustomConditionSettings.js';
import { registerApplyEffectQuery } from './utils/actor/applyEffectToActor.js';
import { registerGiveWoundsQuery } from './utils/actor/giveWounds.js';
import { registerMarkLifecycleHooks } from './utils/actor/markLifecycle.js';
import { registerUseItemForFreeQuery } from './utils/actor/useItemForFree.js';
import { registerMarkedDeathQuery } from './utils/chargePool/itemUseRecovery.js';
import { registerSpendRuleChargeQuery } from './utils/chargePool/ruleChargeGate.js';
import { registerCardActionQuery } from './utils/chat/cardActions.js';
import { registerCardEventsQuery } from './utils/chat/cardEvents.js';
import { registerInlineUses } from './utils/chat/inlineUses.js';
import { registerHeldChangeQuery } from './utils/heldChange/heldChange.js';
import { registerEndTimedEffectsQuery } from './utils/lastsUntil/endEffects.js';
import { registerEndWaitingQuery } from './utils/lastsUntil/endWaiting.js';
import { registerEscapeHooks } from './utils/lastsUntil/escapeFollow.js';
import { registerSaveRequestHooks } from './utils/saveRequest/saveRequests.js';
import { registerCloseChoiceQuery } from './utils/useItemFree/closeChoice.js';
import { registerAskOwnerQuery } from './utils/wounds/askOwner.js';
import './scss/main.scss';
import { SYSTEM_ID, systemHookName } from '#system';
import {
	getCombatManaGrantForCombat,
	getCombatManaGrantMap,
} from '#utils/actor/combatManaRules.js';
import { endInitiativeMana } from '#utils/combat/initiativeManaRoll.js';
import { injectViteHmrClient } from '#utils/viteHmr.js';

async function clearCombatManaFromCombat(combat: Combat): Promise<void> {
	const combatId = combat.id;
	if (!combatId) return;

	const updates = combat.combatants.reduce<Promise<unknown>[]>((acc, combatant) => {
		const actor = combatant.actor;
		if (!actor || actor.type !== 'character') return acc;
		if (!actor.isOwner) return acc;

		acc.push(endInitiativeMana(actor as never, combatId));

		const manaGrant = getCombatManaGrantForCombat(actor, combatId);
		if (manaGrant <= 0) return acc;

		const grants = getCombatManaGrantMap(actor);
		delete grants[combatId];

		acc.push(
			actor.update({
				'system.resources.mana.baseMax': 0,
				'system.resources.mana.current': 0,
				[`flags.${SYSTEM_ID}.combatManaGrants`]: grants,
			} as Record<string, unknown>),
		);
		return acc;
	}, []);

	if (updates.length > 0) {
		await Promise.all(updates);
	}
}

// Inject Vite HMR client for hot reload support during development
injectViteHmrClient();

/** ----------------------------------- */
//                Hooks
/** ----------------------------------- */
// Dev-build-only: rebrand legacy stable-id flags on world load. See
// src/migration/devFlagRebrand.ts for details. Must be registered before
// the main `init` handler so it fires first.
Hooks.once('init', runDevFlagRebrandPreInit);
Hooks.once('init', () => {
	init();
	registerSheets();
});
Hooks.once('setup', setup);
Hooks.once('ready', ready);
Hooks.once('i18nInit', i18nInit);
// Must stay after `i18nInit`, which replaces the condition dictionaries with localized copies, and
// cannot move to `setup`: documents initialize in between, and a rule naming a custom condition
// would fail its `choices` validation and be dropped from its RulesManager without an error.
Hooks.once('i18nInit', registerCustomConditionSettings);

Hooks.on('canvasInit', canvasInit);
Hooks.on('renderChatMessageHTML', renderChatMessageHTML);
Hooks.on('renderCompendium', renderCompendium);

(Hooks.on as (event: string, fn: (...args: object[]) => void) => number)(
	'renderNimbleTokenHUD',
	renderNimbleTokenHUD,
);

type HookFn = (...args: object[]) => undefined | boolean | Promise<undefined | boolean>;
(Hooks.on as (event: string, fn: HookFn) => number)(
	'preCreateActiveEffect',
	handleAutomaticConditionApplication.preCreate as object as HookFn,
);
(Hooks.on as (event: string, fn: HookFn) => number)(
	'preDeleteActiveEffect',
	handleAutomaticConditionApplication.preDelete as object as HookFn,
);
(Hooks.on as (event: string, fn: HookFn) => number)(
	'createActiveEffect',
	handleAutomaticConditionApplication.postCreate as object as HookFn,
);
(Hooks.on as (event: string, fn: HookFn) => number)(
	'deleteActiveEffect',
	handleAutomaticConditionApplication.postDelete as object as HookFn,
);

// Condition immunity — block protected conditions before application
(Hooks.on as (event: string, fn: HookFn) => number)(
	systemHookName('preApplyCondition'),
	conditionImmunityGuard as object as HookFn,
);

Hooks.on('hotbarDrop', onHotbarDrop);
registerCombatantDefeatSync();
registerCombatantHealthStateSync();
registerDyingActionLimitSync();
registerPendingActionDeltaFold();
registerChargeSystemHooks();
registerDemandControlHooks();
registerHoldOnTargetHooks();
registerFreeAssessHooks();
registerHeldChangeQuery();
registerMarkedDeathQuery();
registerManaSeedingHooks();
registerActionEconomySystemHooks();
registerDicePoolSystemHooks();
registerWoundTriggerHooks();
registerHealedTriggerHooks();
registerTurnTriggerHooks();
registerKillTriggerHooks();
registerBloodiedTriggerHooks();
registerInitiativeTriggerHooks();
registerAttackedTriggerHooks();
registerPoolDieToMaxTriggerHooks();
registerDiscardedCritTriggerHooks();
registerDicePoolTurnTriggerHooks();
registerPoolGainMessageHooks();
registerEncounterEndTriggerHooks();
registerMarkLifecycleHooks();
registerActorTransformEntryPoints();
registerActorTransformInActorsSidebar();
registerActorTransformationHooks();
registerBankedDamageReductionExpiryHooks();
registerTemporaryHitDiceExpiryHooks();
registerLastsUntilHooks();
registerEmptyPoolsAtEndHooks();
registerDeleteItemOriginEffectsHooks();
registerGrantedSpellHooks();
registerKeptItemHooks();
registerChangeEffectOnCreateHooks();
registerSelfEffectsOnUseHooks();
registerSaverStepsHooks();
registerSaveRunHooks();
registerPoolEmptyEffectHooks();
registerDieResultEffectHooks();
registerDamageBackOnAttackHooks();
registerAttackMissHooks();
registerFirstAttackHalveHooks();
registerEndTimedEffectsQuery();
registerEndWaitingQuery();
registerCardEventsQuery();
registerInlineUses();
registerApplyEffectQuery();
registerGiveWoundsQuery();
registerSpendRuleChargeQuery();
registerAskOwnerQuery();
registerUseItemForFreeQuery();
registerCloseChoiceQuery();
registerMinionGroupTokenBadges();
registerAnchoredCompanionTokens();
registerSummonLifetimeHooks();
registerMovementHistoryRefresh();
registerArmedMovementOfferIndex();
registerTeleportStreakHooks();
registerMinionGroupTokenActions();
registerTokenCombatantSync();
registerRuleEventDispatch();
registerSaveResolvedHooks();
registerCritDiceSaveHooks();
registerSaveRequestHooks();
registerEscapeHooks();
registerCardActionQuery();
registerChaosOnCritHooks();
registerChaosOnUseHooks();
registerChaosWhisperHooks();
registerModuleIntegrations();

// Refresh tokens when combat ends to remove turn indicators
Hooks.on('deleteCombat', async (combat: Combat) => {
	await clearCombatManaFromCombat(combat);

	if (!canvas?.ready || !canvas?.tokens) return;

	// Refresh all tokens on the canvas to clear turn indicators
	for (const token of canvas.tokens.placeables) {
		token.renderFlags.set({ refreshTurnMarker: true });
	}
});

// Also clear temporary combat mana when combat is ended without being deleted.
Hooks.on('updateCombat', async (combat: Combat) => {
	const isEnded = !combat.started || combat.round === 0;
	if (!isEnded) return;

	await clearCombatManaFromCombat(combat);
});

// Accept HMR updates during development
// For FoundryVTT, a full reload is typically safest when JS changes
if (import.meta.hot) {
	import.meta.hot.accept();
}
