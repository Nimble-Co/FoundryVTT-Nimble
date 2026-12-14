import { systemHookName } from '#system';
import type { MovementRecord } from '#types/movement.js';
import type {
	CreatureMissedContext,
	EncounterEndContext,
	ItemUsedContext,
	MinionDiedContext,
	MovementFinishedContext,
	NimbleBaseRule,
	RoundChangedContext,
	SaveResolvedContext,
} from '../models/rules/base.js';
import {
	isMovementTrackingAutomationEnabled,
	isRuleAutomationEnabled,
} from '../settings/automationSettings.js';
import { sideTokenOf } from '../utils/actor/isEnemyAttacker.js';
import { originOfCard, originOwnerRules } from '../utils/damage/attackOrigin.js';
import { cardMisses } from '../utils/damage/cardMisses.js';
import { isActiveGM } from '../utils/isActiveGM.js';
import { keyedQueue } from '../utils/keyedQueue.js';
import { type AttackMissedPayload, missReportedFor } from './attackMiss.js';
import { onRuleEvent } from './ruleEvents.js';

interface ActorWithRules {
	rules?: NimbleBaseRule[];
}

interface SceneToken {
	actor?: ActorWithRules | null;
	parent?: { tokens?: Iterable<SceneToken> } | null;
}

/** Each creature with a token on the scene of `token`, once, with its first token there; not `except`. */
function othersOnScene(
	token: SceneToken | null | undefined,
	except: unknown,
): { token: SceneToken; actor: ActorWithRules }[] {
	const seen = new Set<unknown>([except]);
	const others: { token: SceneToken; actor: ActorWithRules }[] = [];
	for (const each of token?.parent?.tokens ?? []) {
		const actor = each.actor;
		if (!actor || each === token || seen.has(actor)) continue;
		seen.add(actor);
		others.push({ token: each, actor });
	}
	return others;
}

const isMinion = (actor: unknown) => {
	const minion = actor as { type?: string; tags?: Set<string> } | null;
	return minion?.type === 'minion' || minion?.tags?.has('minion') === true;
};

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

/** Each miss of a card, against each target, reaches every other creature on the attacker's scene. */
function hearMisses(card: unknown): void {
	if (!isActiveGM()) return;
	for (const miss of cardMisses(card as never)) {
		const attackerToken = miss.attackerToken as SceneToken | null;
		for (const { token, actor } of othersOnScene(attackerToken, miss.attacker)) {
			const missed: CreatureMissedContext = {
				sourceItem: miss.sourceItem as CreatureMissedContext['sourceItem'],
				sourceActor: miss.attacker as CreatureMissedContext['sourceActor'],
				targetActor: miss.target as CreatureMissedContext['targetActor'],
				card: card as ChatMessage,
				isCritical: false,
				isMiss: true,
				discardedCritTriggers: false,
				actor: actor as unknown as CreatureMissedContext['actor'],
				token: token as unknown as TokenDocument,
				attackerToken: attackerToken as unknown as TokenDocument,
			};
			void dispatch(actor, 'onCreatureMissed', missed);
		}
	}
}

/** A reroll can turn a hit into a miss, and a group attack can change its rows. */
function hearChangedMisses(card: unknown, changes: unknown): void {
	const system = (changes as { system?: Record<string, unknown> } | null)?.system;
	if (system && ('isMiss' in system || 'rows' in system)) hearMisses(card);
}

/** Every other creature on the scene of a minion that died hears it. */
function handleMinionKilled(death: { actor: unknown; cardId?: string }): void {
	if (!isMinion(death.actor)) return;
	const minionToken = sideTokenOf(death.actor as never) as SceneToken | null;
	for (const { actor } of othersOnScene(minionToken, death.actor)) {
		const heard: MinionDiedContext = {
			actor: actor as unknown as MinionDiedContext['actor'],
			minion: death.actor as MinionDiedContext['minion'],
			...(death.cardId ? { cardId: death.cardId } : {}),
			death,
		};
		void dispatch(actor, 'onMinionDied', heard);
	}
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

interface CombatWithCombatants {
	combatants?: { contents?: Array<{ actor?: ActorWithRules | null }> };
}

function actorsOf(combat: Combat): ActorWithRules[] {
	const combatants = (combat as unknown as CombatWithCombatants).combatants?.contents ?? [];
	return combatants.flatMap((combatant) => (combatant.actor ? [combatant.actor] : []));
}

function registerEventDispatch(): void {
	const toRules = (methodName: keyof NimbleBaseRule) => (context: { actor: unknown }) =>
		void dispatch(context.actor as ActorWithRules, methodName, context);
	onRuleEvent('killed', toRules('onActorKilled'));
	onRuleEvent('killed', handleMinionKilled);
	onRuleEvent('dying', toRules('onActorDying'));
	onRuleEvent('healed', toRules('onActorHealed'));
	onRuleEvent('wounded', toRules('onActorWounded'));
	onRuleEvent('turnStart', toRules('onTurnStart'));
	onRuleEvent('turnEnd', toRules('onTurnEnd'));
	onRuleEvent('rest', toRules('onRest'));
	onRuleEvent('initiativeRolled', toRules('onInitiativeRolled'));
	onRuleEvent('poolGained', toRules('onPoolGain'));
	onRuleEvent('chargePoolGained', toRules('onChargePoolGain'));
	onRuleEvent('itemActivated', (context) =>
		dispatch(context.sourceActor as unknown as ActorWithRules, 'onItemActivated', context),
	);
	onRuleEvent('actorTransformEvent', ({ rules, ...context }) =>
		dispatchToRules(rules, 'onActorTransformEvent', context),
	);
	onRuleEvent('roundChanged', ({ combat, round }) => {
		for (const actor of actorsOf(combat)) {
			const context: RoundChangedContext = {
				combat,
				actor: actor as unknown as RoundChangedContext['actor'],
				round,
			};
			void dispatch(actor, 'onRoundChanged', context);
		}
	});
	onRuleEvent('encounterEnd', ({ combat }) => {
		for (const actor of actorsOf(combat)) {
			const context: EncounterEndContext = {
				combat,
				actor: actor as unknown as EncounterEndContext['actor'],
			};
			void dispatch(actor, 'onEncounterEnd', context);
		}
	});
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
	onHook('createChatMessage', hearMisses as HookFn);
	onHook('updateChatMessage', hearChangedMisses as HookFn);
	onHook(systemHookName('discardedCritTriggered'), handleDiscardedCritTriggered as HookFn);
	onHook(systemHookName('saveResolved'), handleSaveResolved as HookFn);
	onHook(systemHookName('movementFinished'), handleMovementFinished as HookFn);
	registerEventDispatch();
}

export type { NimbleSavePayload };
