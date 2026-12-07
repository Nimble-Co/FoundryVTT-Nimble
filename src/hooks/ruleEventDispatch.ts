import { systemHookName } from '#system';
import type { FreeUseCause } from '#types/cardEvent.d.ts';
import type { MovementRecord } from '#types/movement.js';
import type {
	ActorDyingContext,
	ActorHealthContext,
	EncounterEndContext,
	FormEventContext,
	InitiativeRolledContext,
	ItemActivatedContext,
	ItemUsedContext,
	MovementFinishedContext,
	NimbleBaseRule,
	PoolGainContext,
	RestContext,
	RoundChangedContext,
	SaveResolvedContext,
	TurnContext,
} from '../models/rules/base.js';
import {
	isMovementTrackingAutomationEnabled,
	isRuleAutomationEnabled,
} from '../settings/automationSettings.js';
import { getActorHealthState, isActorDead } from '../utils/actor/actorHealthState.js';
import {
	ACTOR_HP_PATHS,
	ACTOR_WOUNDS_PATHS,
	hasAnyActorChangeAt,
	hpBeforeUpdate,
	hpGained,
} from '../utils/actor/actorHpChangePaths.js';
import { originOfCard, originOwnerRules } from '../utils/damage/attackOrigin.js';
import {
	type ChargePoolChangedPayload,
	gainedChargePoolIdentifier,
	gainedPoolIdentifier,
	type PoolChangedPayload,
} from '../utils/dicePool/poolGain.js';
import { isActiveGM } from '../utils/isActiveGM.js';
import { keyedQueue } from '../utils/keyedQueue.js';
import { type AttackMissedPayload, missReportedFor } from './attackMiss.js';

const DYING_STATUS_ID = 'dying';

interface ActorWithRules {
	rules?: NimbleBaseRule[];
}

interface ItemWithActor {
	actor: ActorWithRules | null;
}

interface NimbleDamageAppliedPayload {
	sourceItem: unknown;
	sourceActor: ActorWithRules;
	targetActor: ActorWithRules;
	card: ChatMessage | null;
	isCritical: boolean;
	isMiss: boolean;
	discardedCritTriggers?: boolean;
	/** The targets' crit triggers for the discarded crit have already fired. */
	discardedCritTriggersFired?: boolean;
}

interface NimbleDiscardedCritTriggeredPayload {
	sourceItem: unknown;
	sourceActor: ActorWithRules | null;
	targetActor: ActorWithRules;
	card: ChatMessage | null;
	isCritical: boolean;
	isMiss: boolean;
}

interface NimbleSavePayload {
	actor: ActorWithRules;
	saveType: string;
	outcome: 'pass' | 'fail' | 'unknown';
	messageId: string;
}

interface NimbleRestPayload {
	actor: ActorWithRules;
	restType: 'safe' | 'field';
}

interface NimbleInitiativePayload {
	actor: ActorWithRules;
	combatant: Combatant;
	rollId?: string;
}

interface NimblePoolGainPayload {
	actor?: ActorWithRules | null;
	poolLabel?: string;
}

interface NimbleConditionAppliedPayload {
	target: ActorWithRules;
	condition: string;
	effect: unknown;
	source: unknown;
	rule: unknown;
}

async function dispatch<TContext>(
	actor: ActorWithRules | null | undefined,
	methodName: keyof NimbleBaseRule,
	context: TContext,
): Promise<void> {
	if (!actor?.rules) return;
	await dispatchToRules(actor.rules, methodName, context);
}

async function dispatchToRules<TContext>(
	rules: readonly NimbleBaseRule[],
	methodName: keyof NimbleBaseRule,
	context: TContext,
): Promise<void> {
	// With rule automation toggled off, only lifecycle events a rule class
	// declares in `alwaysDispatchedEvents` (core plumbing with no manual
	// fallback) still go through; everything else is skipped.
	const automationEnabled = isRuleAutomationEnabled();
	for (const rule of rules) {
		if (!automationEnabled) {
			const alwaysDispatched = (
				rule?.constructor as
					| { alwaysDispatchedEvents?: readonly (keyof NimbleBaseRule)[] }
					| undefined
			)?.alwaysDispatchedEvents;
			if (!alwaysDispatched?.includes(methodName)) continue;
		}
		const method = rule[methodName] as ((ctx: TContext) => Promise<void>) | undefined;
		if (typeof method !== 'function') continue;
		try {
			await method.call(rule, context);
		} catch (error) {
			// eslint-disable-next-line no-console
			console.warn(`Nimble | ruleEventDispatch ${String(methodName)} failed`, error);
		}
	}
}

function handleDamageApplied(payload: NimbleDamageAppliedPayload): void {
	if (!payload.sourceActor || !payload.targetActor) return;
	const context: ItemUsedContext = {
		sourceItem: payload.sourceItem as unknown as ItemUsedContext['sourceItem'],
		sourceActor: payload.sourceActor as unknown as ItemUsedContext['sourceActor'],
		targetActor: payload.targetActor as unknown as ItemUsedContext['targetActor'],
		card: payload.card,
		isCritical: payload.isCritical,
		isMiss: payload.isMiss,
		discardedCritTriggers: payload.discardedCritTriggers === true,
	};
	void dispatch(payload.sourceActor, 'onItemUsed', context);
	void dispatchToRules(
		originOwnerRules<NimbleBaseRule>(payload.sourceActor, originOfCard(payload.card)),
		'onItemUsed',
		context,
	);
	if (payload.isMiss && missReportedFor(payload.card, payload.targetActor)) return;
	void dispatch(payload.targetActor, 'onAttackReceived', {
		...context,
		discardedCritTriggers:
			context.discardedCritTriggers && payload.discardedCritTriggersFired !== true,
	});
}

/**
 * The target's side only. The attacker's `onItemUsed` waits for Apply Damage, as on a hit: a
 * reroll can still turn the miss into a hit.
 */
function handleAttackMissed(payload: AttackMissedPayload): void {
	const context: ItemUsedContext = {
		sourceItem: payload.sourceItem as unknown as ItemUsedContext['sourceItem'],
		sourceActor: payload.sourceActor as unknown as ItemUsedContext['sourceActor'],
		targetActor: payload.targetActor as unknown as ItemUsedContext['targetActor'],
		card: payload.card as ChatMessage | null,
		isCritical: false,
		isMiss: true,
		discardedCritTriggers: false,
	};
	void dispatch(payload.targetActor as unknown as ActorWithRules, 'onAttackReceived', context);
}

function handleDiscardedCritTriggered(payload: NimbleDiscardedCritTriggeredPayload): void {
	if (!payload.targetActor) return;
	const context: ItemUsedContext = {
		sourceItem: payload.sourceItem as unknown as ItemUsedContext['sourceItem'],
		sourceActor: payload.sourceActor as unknown as ItemUsedContext['sourceActor'],
		targetActor: payload.targetActor as unknown as ItemUsedContext['targetActor'],
		card: payload.card,
		isCritical: payload.isCritical,
		isMiss: payload.isMiss,
		discardedCritTriggers: true,
	};
	void dispatch(payload.targetActor, 'onAttackReceived', context);
}

// Registered for BOTH the combatTurn and combatRound workflow hooks: a turn
// advance that wraps to a new round fires only combatRound (Combat#nextTurn
// delegates to nextRound), so without the second registration the last
// combatant in initiative would never receive onTurnEnd and the first would
// never receive onTurnStart.
function handleCombatTurn(
	combat: Combat,
	updateData: { round: number; turn: number | null },
	updateOptions: { direction?: number },
): void {
	if (!combat?.turns?.length) return;
	// Backwards navigation undoes turns rather than ending them; core runs
	// no turn lifecycle events for rewinds and neither do we.
	if (updateOptions?.direction === -1) return;

	const previousCombatant = combat.combatant ?? null;
	const previousActor = (previousCombatant?.actor ?? null) as ActorWithRules | null;
	if (previousCombatant && previousActor) {
		const endContext: TurnContext = {
			combat,
			combatant: previousCombatant,
			actor: previousActor as unknown as TurnContext['actor'],
			// The hook runs before the update, so the combat is still on the turn that ends.
			place: { round: Number(combat.round) || 0, turn: combat.turn ?? null },
		};
		void dispatch(previousActor, 'onTurnEnd', endContext);
	}

	const nextCombatant = updateData.turn === null ? null : (combat.turns[updateData.turn] ?? null);
	const nextActor = (nextCombatant?.actor ?? null) as ActorWithRules | null;
	if (nextCombatant && nextActor) {
		const startContext: TurnContext = {
			combat,
			combatant: nextCombatant,
			actor: nextActor as unknown as TurnContext['actor'],
		};
		void dispatch(nextActor, 'onTurnStart', startContext);
	}
}

// Nimble's own turn-start hook fires once per turn start, on the active GM only,
// unlike combatTurn, which runs on the client that advanced the turn.
async function handleActiveGmTurnStart(
	combatant: Combatant,
	place?: TurnContext['place'],
): Promise<void> {
	const actor = (combatant?.actor ?? null) as ActorWithRules | null;
	if (!actor) return;
	const context: TurnContext = {
		combat: combatant.combat as Combat,
		combatant,
		actor: actor as unknown as TurnContext['actor'],
		...(place ? { place } : {}),
	};
	await dispatch(actor, 'onActiveGmTurnStart', context);
}

// The pool-changed hooks fire only on the client that changed the pool.
function poolGainHandler<TPayload extends NimblePoolGainPayload>(
	methodName: 'onPoolGain' | 'onChargePoolGain',
	gainedIdentifier: (payload: TPayload) => string | null,
): (payload: TPayload) => Promise<void> {
	return async (payload) => {
		const poolIdentifier = gainedIdentifier(payload);
		const actor = payload?.actor ?? null;
		if (poolIdentifier === null || !actor) return;
		const context: PoolGainContext = {
			actor: actor as unknown as PoolGainContext['actor'],
			poolIdentifier,
			poolLabel: payload.poolLabel,
		};
		await dispatch(actor, methodName, context);
	};
}

const handlePoolChanged = poolGainHandler<NimblePoolGainPayload & PoolChangedPayload>(
	'onPoolGain',
	gainedPoolIdentifier,
);
const handleChargePoolChanged = poolGainHandler<NimblePoolGainPayload & ChargePoolChangedPayload>(
	'onChargePoolGain',
	gainedChargePoolIdentifier,
);

function handleActorUpdate(
	actor: Actor.Implementation,
	changes: Record<string, unknown>,
	options?: unknown,
): void {
	const hpChanged = hasAnyActorChangeAt(changes, [ACTOR_HP_PATHS.value]);
	// Death can arrive via a wounds-only update: a dying PC at 0 HP gains
	// their final wound without the HP value moving at all.
	const woundsChanged = hasAnyActorChangeAt(changes, [ACTOR_WOUNDS_PATHS.value]);
	if (!hpChanged && !woundsChanged) return;

	const typedActor = actor as unknown as Actor.Implementation & {
		system: { attributes: { hp: { value: number } } };
	};
	const currentHp = typedActor.system.attributes.hp.value ?? 0;

	const actorWithRules = actor as unknown as ActorWithRules;
	const healthContext: ActorHealthContext = {
		actor: actor as unknown as ActorHealthContext['actor'],
		previousHp: hpBeforeUpdate(options) ?? currentHp,
		currentHp,
	};

	if (currentHp <= 0) {
		if (isActorDead(actor)) {
			void dispatch(actorWithRules, 'onActorKilled', healthContext);
		} else if (hpChanged) {
			// Only an HP drop signals entering the Dying state; a wound gained
			// while already dying must not re-fire it.
			const dyingContext: ActorDyingContext = {
				actor: actor as unknown as ActorDyingContext['actor'],
				source: null,
			};
			void dispatch(actorWithRules, 'onActorDying', dyingContext);
		}
		return;
	}

	if (!hpChanged) return;
	if (hpGained(actor, options) > 0) {
		void dispatch(actorWithRules, 'onActorHealed', healthContext);
	}
	const healthState = getActorHealthState(actor);
	if (healthState === 'bloodied' || healthState === 'lastStand') {
		void dispatch(actorWithRules, 'onActorWounded', healthContext);
	}
}

const saveResultQueues = keyedQueue();

/** The results of one card go to the rules one at a time, so a pass finds the effect of its fail. */
function handleSaveResolved(payload: NimbleSavePayload): void {
	const context: SaveResolvedContext = {
		actor: payload.actor as unknown as SaveResolvedContext['actor'],
		saveType: payload.saveType,
		outcome: payload.outcome,
		messageId: payload.messageId,
	};
	void saveResultQueues.run(payload.messageId, () =>
		dispatch(payload.actor, 'onSaveResolved', context).catch((error) =>
			console.warn('Nimble | ruleEventDispatch onSaveResolved failed', error),
		),
	);
}

function handleRest(payload: NimbleRestPayload): void {
	const context: RestContext = {
		actor: payload.actor as unknown as RestContext['actor'],
		restType: payload.restType,
	};
	void dispatch(payload.actor, 'onRest', context);
}

function handleInitiativeRolled(payload: NimbleInitiativePayload): void {
	const context: InitiativeRolledContext = {
		actor: payload.actor as unknown as InitiativeRolledContext['actor'],
		combatant: payload.combatant,
		...(payload.rollId ? { rollId: payload.rollId } : {}),
	};
	void dispatch(payload.actor, 'onInitiativeRolled', context);
}

interface NimbleFormEventPayload {
	actor: ActorWithRules;
	events: FormEventContext['events'];
	/** The rules whose conditions passed when the events happened. */
	rules: NimbleBaseRule[];
	host: FormEventContext['host'];
	startedForm?: string;
}

function handleFormEvent({
	actor,
	events,
	rules,
	host,
	startedForm,
}: NimbleFormEventPayload): void {
	const context: FormEventContext = {
		actor: actor as unknown as FormEventContext['actor'],
		events,
		host,
		...(startedForm ? { startedForm } : {}),
	};
	void dispatchToRules(rules, 'onFormEvent', context);
}

interface UseItemContext {
	targets?: Array<{ actor?: ActorWithRules | null; document?: TokenDocument } | null>;
	manaSpent?: number;
	free?: FreeUseCause | null;
}

function handleUseItem(
	item: ItemWithActor | null,
	card: ChatMessage | null,
	context: UseItemContext,
): void {
	const sourceActor = item?.actor ?? null;
	if (!sourceActor) return;
	dispatchItemActivated(sourceActor, item, card, context);
}

/** An Unarmed Strike has no item, so it fires no `useItem` hook. */
function handleUnarmedStrike(
	actor: ActorWithRules | null,
	card: ChatMessage | null,
	context: UseItemContext,
): void {
	if (actor) dispatchItemActivated(actor, null, card, context);
}

function dispatchItemActivated(
	sourceActor: ActorWithRules,
	item: ItemWithActor | null,
	card: ChatMessage | null,
	context: UseItemContext,
): void {
	// Resolve the activation's targets so target-marking rules (e.g. a Hunter's
	// quarry) can act on them. Self-toggle rules simply ignore these fields.
	const targetTokens: TokenDocument[] = [];
	const targetActors: ActorWithRules[] = [];
	for (const target of context?.targets ?? []) {
		if (!target) continue;
		if (target.document) targetTokens.push(target.document);
		if (target.actor) targetActors.push(target.actor);
	}

	const activatedContext: ItemActivatedContext = {
		sourceItem: item as unknown as ItemActivatedContext['sourceItem'],
		sourceActor: sourceActor as unknown as ItemActivatedContext['sourceActor'],
		targetActors: targetActors as unknown as ItemActivatedContext['targetActors'],
		targetTokens,
		card,
		...(typeof context?.manaSpent === 'number' ? { manaSpent: context.manaSpent } : {}),
		...(context?.free ? { free: context.free } : {}),
	};
	void dispatch(sourceActor, 'onItemActivated', activatedContext);
}

// Encounter-end dedup: updateCombat with started:false fires first when the
// GM ends combat normally; deleteCombat fires as fallback (or when combat is
// just deleted from the tracker). The same combat ID can hit both, so we
// record dispatched IDs in updateCombat and clear them inside deleteCombat
// after the dedup check. Same pattern as
// src/hooks/dicePoolTriggers/encounterEndTrigger.ts.
const dispatchedEncounterEndIds = new Set<string>();

function getCombatIdentifier(combat: CombatWithCombatants): string | null {
	if (typeof combat.id !== 'string') return null;
	const trimmed = combat.id.trim();
	return trimmed.length > 0 ? trimmed : null;
}

interface CombatWithCombatants {
	id: string | null | undefined;
	combatants?: { contents?: Array<{ actor?: ActorWithRules | null }> };
}

function dispatchEncounterEnd(combat: CombatWithCombatants): void {
	const combatants = combat.combatants?.contents ?? [];
	for (const combatant of combatants) {
		const actor = combatant.actor ?? null;
		if (!actor) continue;
		const ctx: EncounterEndContext = {
			combat: combat as unknown as Combat,
			actor: actor as unknown as EncounterEndContext['actor'],
		};
		void dispatch(actor, 'onEncounterEnd', ctx);
	}
}

function handleUpdateCombat(combat: CombatWithCombatants, change: Record<string, unknown>): void {
	// Round counter changed (turn advance across a boundary, round buttons,
	// or a manual tracker edit, forwards or backwards). Turn hooks do not
	// cover every one of these transitions, so rules with round-stamped
	// state get notified from the document update itself.
	if (typeof change.round === 'number') {
		const combatants = combat.combatants?.contents ?? [];
		for (const combatant of combatants) {
			const actor = combatant.actor ?? null;
			if (!actor) continue;
			const ctx: RoundChangedContext = {
				combat: combat as unknown as Combat,
				actor: actor as unknown as RoundChangedContext['actor'],
				round: change.round,
			};
			void dispatch(actor, 'onRoundChanged', ctx);
		}
	}

	if (change.started !== false) return;
	const combatId = getCombatIdentifier(combat);
	if (combatId && dispatchedEncounterEndIds.has(combatId)) return;
	if (combatId) dispatchedEncounterEndIds.add(combatId);
	dispatchEncounterEnd(combat);
}

function handleDeleteCombat(combat: CombatWithCombatants): void {
	const combatId = getCombatIdentifier(combat);
	const alreadyHandled = combatId ? dispatchedEncounterEndIds.has(combatId) : false;
	if (!alreadyHandled) {
		dispatchEncounterEnd(combat);
	}
	if (combatId) dispatchedEncounterEndIds.delete(combatId);
}

function handleConditionApplied(payload: NimbleConditionAppliedPayload): void {
	if (payload.condition !== DYING_STATUS_ID) return;
	const targetActor = payload.target;
	if (!targetActor) return;
	const ctx: ActorDyingContext = {
		actor: targetActor as unknown as ActorDyingContext['actor'],
		source: payload.source as ActorDyingContext['source'],
	};
	void dispatch(targetActor, 'onActorDying', ctx);
}

// The record is built on every client; only the active GM dispatches it, to the
// mover first and then to every other actor with a token on the same scene.
async function handleMovementFinished(record: MovementRecord): Promise<void> {
	if (!isActiveGM() || !isMovementTrackingAutomationEnabled()) return;
	const tokens = (record.token.parent?.tokens ?? []) as Iterable<TokenDocument>;
	const seen = new Set<Actor>();
	const observers: { token: TokenDocument; actor: Actor }[] = [];
	if (record.actor) {
		seen.add(record.actor);
		observers.push({ token: record.token, actor: record.actor });
	}
	for (const token of tokens) {
		const actor = token.actor;
		if (!actor || seen.has(actor)) continue;
		seen.add(actor);
		observers.push({ token, actor });
	}
	for (const { token, actor } of observers) {
		const context: MovementFinishedContext = {
			record,
			actor: actor as unknown as MovementFinishedContext['actor'],
			token,
			isMover: actor === record.actor,
		};
		await dispatch(actor as unknown as ActorWithRules, 'onMovementFinished', context);
	}
}

let didRegister = false;

type HookFn = (...args: unknown[]) => void;
const onHook = (event: string, handler: HookFn): number =>
	(Hooks.on as (ev: string, fn: HookFn) => number)(event, handler);

export default function registerRuleEventDispatch(): void {
	if (didRegister) return;
	didRegister = true;

	onHook(systemHookName('damageApplied'), handleDamageApplied as HookFn);
	onHook(systemHookName('attackMissed'), handleAttackMissed as HookFn);
	onHook(systemHookName('discardedCritTriggered'), handleDiscardedCritTriggered as HookFn);
	onHook(systemHookName('useItem'), handleUseItem as HookFn);
	onHook(systemHookName('unarmedStrike'), handleUnarmedStrike as HookFn);
	onHook('combatTurn', handleCombatTurn as HookFn);
	onHook('combatRound', handleCombatTurn as HookFn);
	onHook('updateActor', handleActorUpdate as HookFn);
	onHook(systemHookName('saveResolved'), handleSaveResolved as HookFn);
	onHook(systemHookName('rest'), handleRest as HookFn);
	onHook(systemHookName('initiativeRolled'), handleInitiativeRolled as HookFn);
	onHook(systemHookName('formEvent'), handleFormEvent as HookFn);
	onHook('updateCombat', handleUpdateCombat as HookFn);
	onHook('deleteCombat', handleDeleteCombat as HookFn);
	onHook(systemHookName('conditionApplied'), handleConditionApplied as HookFn);
	onHook(systemHookName('movementFinished'), handleMovementFinished as HookFn);
	onHook(systemHookName('dicePool.changed'), handlePoolChanged as HookFn);
	onHook(systemHookName('chargePool.changed'), handleChargePoolChanged as HookFn);
	onHook('nimbleCombatTurnStart', handleActiveGmTurnStart as HookFn);
}

export type { NimbleSavePayload, NimbleRestPayload, NimbleInitiativePayload };
