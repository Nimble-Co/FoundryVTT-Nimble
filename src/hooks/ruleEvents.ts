import { systemHookName } from '#system';
import type { FreeUseCause, TurnPlace } from '#types/cardEvent.d.ts';
import {
	getActorHealthState,
	isActorBloodied,
	isActorDead,
} from '#utils/actor/actorHealthState.js';
import {
	ACTOR_HP_PATHS,
	ACTOR_WOUNDS_PATHS,
	hasAnyActorChangeAt,
	hpBeforeUpdate,
	hpGained,
	woundsGained,
} from '#utils/actor/actorHpChangePaths.js';
import { getActorHpValue } from '#utils/actor/actorResources.js';
import { damageCardIdOf } from '#utils/damage/damageCard.js';
import { isActiveGM } from '#utils/isActiveGM.js';
import { STATUS_EFFECT_IDS } from '../config/registerConditionsConfig.js';
import type {
	ActorDyingContext,
	ActorHealthContext,
	ActorTransformEventContext,
	InitiativeRolledContext,
	ItemActivatedContext,
	NimbleBaseRule,
	PoolGainContext,
	RestContext,
	TurnContext,
} from '../models/rules/base.js';
import {
	type ChargePoolChangedPayload,
	gainedChargePoolIdentifier,
	gainedPoolIdentifier,
	type PoolChangedPayload,
} from '../utils/dicePool/poolGain.js';

type RuleEventClient = 'activeGm' | 'actingUser';

interface WoundsGainedContext {
	actor: ActorHealthContext['actor'];
	count: number;
}

interface CombatEventContext {
	combat: Combat;
}

interface RoundChangedEventContext extends CombatEventContext {
	round: number;
}

interface ActorTransformEventPayload extends ActorTransformEventContext {
	/** The rules whose conditions passed when the events happened. */
	rules: NimbleBaseRule[];
}

interface RuleEventContexts {
	/** At 0 HP and dead (`isActorDead`). */
	killed: ActorHealthContext;
	/** HP dropped to 0 and the creature is not dead, or the Dying condition was applied. */
	dying: ActorDyingContext;
	/** HP changed to 0: the Lasts Until 0 HP moment, also when the creature is dead. */
	zeroHp: ActorHealthContext;
	/** HP went up (see `hpGained`). */
	healed: ActorHealthContext;
	/** HP changed and the creature is Bloodied or on its Last Stand. */
	wounded: ActorHealthContext;
	/** HP or max HP changed and the creature is Bloodied. */
	bloodied: ActorHealthContext;
	/** The creature gained Wounds. */
	woundsGained: WoundsGainedContext;
	/** A turn starts: the combat document says it once for each turn. */
	turnStart: TurnContext;
	/** A turn ends: the combat document says it once for each turn. */
	turnEnd: TurnContext;
	/** The round counter changed, forwards or backwards. */
	roundChanged: RoundChangedEventContext;
	/** The combat ended or was deleted: once for each end. */
	encounterEnd: CombatEventContext;
	/** An item, or an Unarmed Strike, was used. */
	itemActivated: ItemActivatedContext;
	rest: RestContext;
	initiativeRolled: InitiativeRolledContext;
	/** A dice pool gained dice. */
	poolGained: PoolGainContext;
	/** A charge pool gained charges. */
	chargePoolGained: PoolGainContext;
	actorTransformEvent: ActorTransformEventPayload;
}

type RuleEvent = keyof RuleEventContexts;

/**
 * The client that sends each event. An active-GM event is found on every client and sent on the
 * active GM only. An acting-user event is sent on the client of the user who acted.
 */
const RULE_EVENT_CLIENTS: { readonly [E in RuleEvent]: RuleEventClient } = {
	killed: 'activeGm',
	dying: 'activeGm',
	zeroHp: 'activeGm',
	healed: 'activeGm',
	wounded: 'activeGm',
	bloodied: 'activeGm',
	woundsGained: 'activeGm',
	turnStart: 'activeGm',
	turnEnd: 'activeGm',
	roundChanged: 'activeGm',
	encounterEnd: 'activeGm',
	itemActivated: 'actingUser',
	rest: 'actingUser',
	initiativeRolled: 'actingUser',
	poolGained: 'actingUser',
	chargePoolGained: 'actingUser',
	actorTransformEvent: 'actingUser',
};

type Listener<E extends RuleEvent> = (context: RuleEventContexts[E]) => unknown;

const listeners = new Map<RuleEvent, Listener<never>[]>();

function isThisClient(client: RuleEventClient): boolean {
	// The hook of an acting-user event runs only on the client of that user.
	return client === 'actingUser' || isActiveGM();
}

function send<E extends RuleEvent>(event: E, context: RuleEventContexts[E]): void {
	if (!isThisClient(RULE_EVENT_CLIENTS[event])) return;
	const failed = (error: unknown) =>
		console.error(`Nimble | A ${event} rule event listener failed`, error);
	for (const listener of listeners.get(event) ?? []) {
		try {
			void Promise.resolve((listener as Listener<E>)(context)).catch(failed);
		} catch (error) {
			failed(error);
		}
	}
}

function onRuleEvent<E extends RuleEvent>(event: E, listener: Listener<E>): void {
	registerRuleEvents();
	const list = listeners.get(event) ?? [];
	list.push(listener as Listener<never>);
	listeners.set(event, list);
}

type HealthActor = ActorHealthContext['actor'];
type ActorDocument = Parameters<typeof isActorDead>[0];

function healthContextOf(actor: HealthActor, options: unknown): ActorHealthContext {
	const currentHp = getActorHpValue(actor as unknown as ActorDocument) ?? 0;
	return { actor, previousHp: hpBeforeUpdate(options) ?? currentHp, currentHp };
}

function onUpdateActor(actor: HealthActor, changes: Record<string, unknown>, options?: unknown) {
	const wounds = woundsGained(actor, options);
	if (wounds > 0) send('woundsGained', { actor, count: wounds });

	const document = actor as unknown as ActorDocument;
	const hpChanged = hasAnyActorChangeAt(changes, [ACTOR_HP_PATHS.value]);
	const hpOrMaxChanged = hpChanged || hasAnyActorChangeAt(changes, [ACTOR_HP_PATHS.max]);
	if (hpOrMaxChanged && isActorBloodied(document))
		send('bloodied', healthContextOf(actor, options));

	// Death can come with a Wound alone: a dying hero at 0 HP gains the last one.
	const woundsChanged = hasAnyActorChangeAt(changes, [ACTOR_WOUNDS_PATHS.value]);
	if (!hpChanged && !woundsChanged) return;

	const context = healthContextOf(actor, options);
	if (context.currentHp <= 0) {
		if (hpChanged) send('zeroHp', context);
		if (isActorDead(document)) {
			const cardId = damageCardIdOf(options);
			send('killed', cardId ? { ...context, cardId } : context);
		}
		// A Wound gained while already dying does not start Dying again.
		else if (hpChanged) send('dying', { actor, source: null });
		return;
	}

	if (!hpChanged) return;
	if (hpGained(actor, options) > 0) send('healed', context);
	const state = getActorHealthState(document);
	if (state === 'bloodied' || state === 'lastStand') send('wounded', context);
}

interface ConditionAppliedPayload {
	target?: HealthActor | null;
	condition?: string;
	source?: unknown;
}

function onConditionApplied(payload: ConditionAppliedPayload): void {
	if (payload?.condition !== STATUS_EFFECT_IDS.dying || !payload.target) return;
	send('dying', {
		actor: payload.target,
		source: (payload.source ?? null) as ActorDyingContext['source'],
	});
}

function onTurn(event: 'turnStart' | 'turnEnd') {
	return (combatant: Combatant, place?: TurnPlace) => {
		const actor = combatant?.actor as TurnContext['actor'] | null | undefined;
		if (!actor) return;
		send(event, {
			combat: combatant.combat as Combat,
			combatant,
			actor,
			...(place ? { place } : {}),
		});
	};
}

const endedCombats = new Set<string>();

/** Combat can end with started set to false, then be deleted: that is one end. */
function endEncounter(combat: Combat): void {
	const id = combat?.id;
	if (id) {
		if (endedCombats.has(id)) return;
		endedCombats.add(id);
	}
	send('encounterEnd', { combat });
}

function onUpdateCombat(combat: Combat, changes: Record<string, unknown>): void {
	if (typeof changes.round === 'number') send('roundChanged', { combat, round: changes.round });
	if (changes.started === false) endEncounter(combat);
	if (changes.started === true && combat.id) endedCombats.delete(combat.id);
}

function onDeleteCombat(combat: Combat): void {
	endEncounter(combat);
	if (combat?.id) endedCombats.delete(combat.id);
}

type ItemActivatedActor = ItemActivatedContext['sourceActor'];

interface UseItemContext {
	targets?: Array<{ actor?: unknown; document?: TokenDocument } | null>;
	manaSpent?: number;
	free?: FreeUseCause | null;
}

function sendItemActivated(
	sourceActor: ItemActivatedActor,
	item: unknown,
	card: ChatMessage | null,
	context: UseItemContext | undefined,
): void {
	const targetTokens: TokenDocument[] = [];
	const targetActors: unknown[] = [];
	for (const target of context?.targets ?? []) {
		if (!target) continue;
		if (target.document) targetTokens.push(target.document);
		if (target.actor) targetActors.push(target.actor);
	}
	send('itemActivated', {
		sourceItem: item as ItemActivatedContext['sourceItem'],
		sourceActor,
		targetActors: targetActors as ItemActivatedContext['targetActors'],
		targetTokens,
		card,
		...(typeof context?.manaSpent === 'number' ? { manaSpent: context.manaSpent } : {}),
		...(context?.free ? { free: context.free } : {}),
	});
}

function onUseItem(
	item: { actor?: ItemActivatedActor | null } | null,
	card: ChatMessage | null,
	context?: UseItemContext,
): void {
	if (item?.actor) sendItemActivated(item.actor, item, card, context);
}

/** An Unarmed Strike has no item, so it fires no `useItem` hook. */
function onUnarmedStrike(
	actor: ItemActivatedActor | null,
	card: ChatMessage | null,
	context?: UseItemContext,
): void {
	if (actor) sendItemActivated(actor, null, card, context);
}

function onRest(payload: RestContext): void {
	send('rest', { actor: payload.actor, restType: payload.restType });
}

function onInitiativeRolled(payload: InitiativeRolledContext): void {
	send('initiativeRolled', {
		actor: payload.actor,
		combatant: payload.combatant,
		...(payload.rollId ? { rollId: payload.rollId } : {}),
	});
}

interface PoolGainPayload {
	actor?: PoolGainContext['actor'] | null;
	poolLabel?: string;
}

function onPoolChanged<TPayload extends PoolGainPayload>(
	event: 'poolGained' | 'chargePoolGained',
	gainedIdentifier: (payload: TPayload) => string | null,
) {
	return (payload: TPayload) => {
		const poolIdentifier = gainedIdentifier(payload);
		if (poolIdentifier === null || !payload?.actor) return;
		send(event, { actor: payload.actor, poolIdentifier, poolLabel: payload.poolLabel });
	};
}

function onActorTransformEvent({
	actor,
	events,
	rules,
	host,
	startedActorTransform,
}: ActorTransformEventPayload): void {
	send('actorTransformEvent', {
		actor,
		events,
		rules,
		host,
		...(startedActorTransform ? { startedActorTransform } : {}),
	});
}

let registered = false;

type HookFn = (...args: never[]) => unknown;
const onHook = (event: string, handler: HookFn): number =>
	(Hooks.on as unknown as (ev: string, fn: HookFn) => number)(event, handler);

/** Turns the Foundry hooks into rule events. Each listener registers it. */
function registerRuleEvents(): void {
	if (registered) return;
	registered = true;
	onHook('updateActor', onUpdateActor);
	onHook(systemHookName('conditionApplied'), onConditionApplied);
	onHook('nimbleCombatTurnStart', onTurn('turnStart'));
	onHook('nimbleCombatTurnEnd', onTurn('turnEnd'));
	onHook('updateCombat', onUpdateCombat);
	onHook('deleteCombat', onDeleteCombat);
	onHook(systemHookName('useItem'), onUseItem);
	onHook(systemHookName('unarmedStrike'), onUnarmedStrike);
	onHook(systemHookName('rest'), onRest);
	onHook(systemHookName('initiativeRolled'), onInitiativeRolled);
	onHook(
		systemHookName('dicePool.changed'),
		onPoolChanged<PoolGainPayload & PoolChangedPayload>('poolGained', gainedPoolIdentifier),
	);
	onHook(
		systemHookName('chargePool.changed'),
		onPoolChanged<PoolGainPayload & ChargePoolChangedPayload>(
			'chargePoolGained',
			gainedChargePoolIdentifier,
		),
	);
	onHook(systemHookName('actorTransformEvent'), onActorTransformEvent);
}

export { onRuleEvent, type RuleEvent };
