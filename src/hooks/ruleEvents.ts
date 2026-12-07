import { systemHookName } from '#system';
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
import { isActiveGM } from '#utils/isActiveGM.js';
import { STATUS_EFFECT_IDS } from '../config/registerConditionsConfig.js';
import type { ActorDyingContext, ActorHealthContext } from '../models/rules/base.js';

type RuleEventClient = 'activeGm' | 'actingUser';

interface WoundsGainedContext {
	actor: ActorHealthContext['actor'];
	count: number;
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
}

type RuleEvent = keyof RuleEventContexts;

/** Each event is found on every client and sent on this one only. */
const RULE_EVENT_CLIENTS: { readonly [E in RuleEvent]: RuleEventClient } = {
	killed: 'activeGm',
	dying: 'activeGm',
	zeroHp: 'activeGm',
	healed: 'activeGm',
	wounded: 'activeGm',
	bloodied: 'activeGm',
	woundsGained: 'activeGm',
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
		if (isActorDead(document)) send('killed', context);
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
}

export { onRuleEvent, type RuleEvent };
