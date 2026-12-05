import { systemHookName } from '#system';
import type { EventHost, FreeUseCause, TurnMomentType, TurnPlace } from '#types/cardEvent.d.ts';
import { getActorHealthState } from '#utils/actor/actorHealthState.js';
import {
	ACTOR_HP_PATHS,
	ACTOR_WOUNDS_PATHS,
	hasAnyActorChangeAt,
	hpGained,
} from '#utils/actor/actorHpChangePaths.js';
import { getActorWoundsValueAndMax } from '#utils/actor/actorResources.js';
import {
	CONDITION_REPLACED_OPTION,
	EFFECT_RECREATED_OPTION,
	replacedWithoutEnd,
} from '#utils/actor/applyConditionToActor.js';
import { STACKED_OPTION } from '#utils/actor/effectStacks.js';
import {
	followTempHpChange,
	TEMP_HP_KEPT_OPTION,
	takeBackTempHp,
} from '#utils/actor/effectTempHp.js';
import { cardOf } from '#utils/chat/inlineUses.js';
import { effectCardIdOf } from '#utils/damage/damageCard.js';
import { tookDamage } from '#utils/damage/damageTaken.js';
import { dealTurnDamage } from '#utils/damage/turnDamage.js';
import { seatOf, sourceOf } from '#utils/lastsUntil/effectSubject.js';
import { endEffectsAt, endOrWaitEffects } from '#utils/lastsUntil/endEffectsAt.js';
import { effectsInactiveAt } from '#utils/lastsUntil/inactiveRound.js';
import { eventHeading, fireEvent, fireItemUseEvents } from '#utils/lastsUntil/lastsUntilEvents.js';
import { turnMoment } from '#utils/lastsUntil/turnMoment.js';
import { dropToZeroOnDelete } from '#utils/lastsUntil/zeroHpAtEnd.js';
import { requestSaves } from '#utils/saveRequest/saveRequests.js';
import { FORM_SIZE_OPTION } from '#utils/transformation/tokenSize.js';
import { STATUS_EFFECT_IDS } from '../config/registerConditionsConfig.js';
import type { DormantConditionData } from '../utils/actor/dormantConditions.js';
import localize from '../utils/localize.js';

type HookFn = (...args: never[]) => unknown;
const on = (event: string, handler: HookFn) =>
	(Hooks.on as unknown as (ev: string, fn: HookFn) => number)(event, handler);

const isActiveGm = () => !!game.user?.isActiveGM;

function onTurn(type: TurnMomentType) {
	return (combatant: Combatant.Implementation, place?: TurnPlace) => {
		const combat = combatant?.combat as Combat | null;
		if (!isActiveGm() || !combat?.id) return;
		const found = turnMoment(type, combatant as never, place);
		if (!found) return;
		const { moment, round } = found;
		const seat = seatOf(combatant);
		// An effect that ends at this moment deals no damage at it.
		void endEffectsAt(
			{ type, combatId: combat.id, seat, round, turn: place?.turn ?? null },
			moment,
			combat,
		)
			.then(() => dealTurnDamage(type, combatant as never, moment))
			.catch((error) => console.error('Nimble | Could not deal the damage of a turn.', error));
		if (type === 'turnEnd') {
			const idle = effectsInactiveAt(combat, seat, round);
			const reason = eventHeading('inactiveRound', { name: combatant.name });
			void endOrWaitEffects(idle, { ...moment, reason }, undefined, { once: 'inactiveRound' });
		}
	};
}

function onRound(type: 'roundStart' | 'roundEnd') {
	return (combat: Combat, context?: TurnPlace) => {
		if (!isActiveGm() || !combat?.id) return;
		const round = context?.round ?? (Number(combat.round) || 0);
		const moment = {
			key: `${combat.id}:${round}::${type}`,
			heading: { key: `NIMBLE.lastsUntil.chat.heading.${type}`, data: { round } },
		};
		void endEffectsAt({ type, combatId: combat.id, round }, moment, combat);
	};
}

const endedCombats = new Set<string>();

/** A combat can start and end again, so each start and each end has its own moment card. */
function endCombat(combat: Combat): void {
	if (!isActiveGm() || !combat?.id || endedCombats.has(combat.id)) return;
	endedCombats.add(combat.id);
	const moment = {
		key: `combatEnd:${combat.id}:${foundry.utils.randomID()}`,
		heading: { key: 'NIMBLE.lastsUntil.chat.heading.combatEnd' },
	};
	void endEffectsAt(
		{ type: 'combatEnd', combatId: combat.id, started: Number(combat.round) > 0 },
		moment,
		combat,
	);
}

/** A core duration can end as combat starts. */
function startCombat(combat: Combat): void {
	if (!isActiveGm() || !combat.id) return;
	endedCombats.delete(combat.id);
	const moment = {
		key: `combatStart:${combat.id}:${foundry.utils.randomID()}`,
		heading: { key: 'NIMBLE.lastsUntil.chat.heading.combatStart' },
	};
	void endEffectsAt({ type: 'combatStart', combatId: combat.id }, moment, combat);
}

function onUpdateCombat(combat: Combat, changes: Record<string, unknown>): void {
	if (changes.started === false) endCombat(combat);
	if (changes.started === true) startCombat(combat);
}

function onDeleteCombat(combat: Combat): void {
	endCombat(combat);
	if (combat.id) endedCombats.delete(combat.id);
}

function onWorldTime(worldTime: number, delta: number): void {
	if (!isActiveGm() || !(delta > 0)) return;
	const moment = {
		key: `time:${worldTime}`,
		heading: { key: 'NIMBLE.lastsUntil.chat.heading.worldTime' },
	};
	void endEffectsAt({ type: 'worldTime', worldTime }, moment);
}

/** "Until its temp HP are gone": one event for each effect whose temp HP link ended. */
function fireTempHpGone(actor: Actor, effectIds: readonly string[]): void {
	for (const id of effectIds) {
		const effect = [...((actor.effects ?? []) as Iterable<ActiveEffect>)].find(
			(each) => each.id === id,
		);
		fireEvent('tempHpGone', actor, { effectIds: [id], effect: effect?.name ?? '' });
	}
}

/** The HP events, read as the rule events read them (`ruleEventDispatch`). */
function onUpdateActor(actor: Actor, changes: Record<string, unknown>, options: unknown): void {
	if (!isActiveGm()) return;
	void followTempHpChange(actor as never, changes, options).then((ended) =>
		fireTempHpGone(actor, ended),
	);
	const hpChanged = hasAnyActorChangeAt(changes, [ACTOR_HP_PATHS.value]);
	const woundsChanged = hasAnyActorChangeAt(changes, [ACTOR_WOUNDS_PATHS.value]);
	if (!hpChanged && !woundsChanged) return;

	const hp = Number(foundry.utils.getProperty(actor, ACTOR_HP_PATHS.value) ?? 0);
	if (hp <= 0) {
		const wounds = getActorWoundsValueAndMax(actor as never);
		const dead = !wounds || wounds.value >= wounds.max;
		if (hpChanged) fireEvent('zeroHp', actor);
		if (dead) fireEvent('die', actor);
		return;
	}
	if (!hpChanged) return;
	if (hpGained(actor, options) > 0) fireEvent('healed', actor);
	const state = getActorHealthState(actor as never);
	if (state === 'bloodied' || state === 'lastStand') fireEvent('wounded', actor);
}

function onUpdateToken(
	token: TokenDocument,
	changes: Record<string, unknown>,
	options?: Record<string, unknown>,
): void {
	if (!isActiveGm() || !('x' in changes || 'y' in changes)) return;
	if (options?.[FORM_SIZE_OPTION]) return;
	fireEvent('move', token.actor as Actor | null);
}

/** The user who deleted the effect owns its holder, so the temp HP comes back on that client. */
/** A replaced copy, or a Form that keeps them on a change, leaves its temp HP to what takes its place. */
function takeBackEffectTempHp(
	effect: ActiveEffect,
	options: Record<string, unknown> | undefined,
	userId: string | undefined,
): void {
	if (userId !== game.user?.id || !(effect.parent instanceof Actor)) return;
	if (options?.[CONDITION_REPLACED_OPTION] || options?.[TEMP_HP_KEPT_OPTION] === effect.id) return;
	const given = (effect.system as { tempHp?: number | null } | undefined)?.tempHp;
	if (given) void takeBackTempHp(effect.parent as never, given);
}

/** The statuses of a new effect, with each status they count as (Stunned counts as Incapacitated). */
/** The conditions of the effect that the holder's Condition Immunity makes dormant. */
function dormantOf(effect: ActiveEffect): string[] {
	const dormant = (effect.parent?.system as DormantConditionData | undefined)?.dormantImmunities;
	return [...(effect.statuses ?? [])].filter((status) => dormant?.has(status));
}

function gainedStatuses(effect: ActiveEffect, dormant: readonly string[] = []): string[] {
	const aliases = (CONFIG.NIMBLE?.conditionCountsAs ?? {}) as Record<string, readonly string[]>;
	const statuses = [...(effect.statuses ?? [])].filter((status) => !dormant.includes(status));
	return [...new Set(statuses.flatMap((status) => [status, ...(aliases[status] ?? [])]))];
}

/** A condition's own effect has its name: a dormant one is no gain of that name either. */
function gainedName(effect: ActiveEffect): string {
	const labels = (CONFIG.NIMBLE?.conditions ?? {}) as Record<string, string>;
	const name = effect.name.trim().toLowerCase();
	const namesDormant = dormantOf(effect).some(
		(status) =>
			name === status.toLowerCase() || name === localize(labels[status] ?? '').toLowerCase(),
	);
	return namesDormant ? '' : effect.name;
}

/** The holder gains the effect, and the creature it came from applies it, on the card of the use. */
function fireGained(effect: ActiveEffect, options?: Record<string, unknown>): void {
	if (!isActiveGm() || !(effect.parent instanceof Actor) || !effect.active) return;
	const cardId = effectCardIdOf(options);
	const card = cardId ? (cardOf(cardId) ?? null) : null;
	const named = {
		effectName: effect.name,
		statuses: gainedStatuses(effect),
		gained: effect,
		effect: effect.name,
	};
	const dormant = dormantOf(effect);
	const gained = dormant.length
		? { ...named, effectName: gainedName(effect), statuses: gainedStatuses(effect, dormant) }
		: named;
	fireEvent('gain', effect.parent, gained, card);
	fireEvent('applyEffect', sourceOf(effect), named, card);
}

function onCreateEffect(effect: ActiveEffect, options?: Record<string, unknown>): void {
	if (!options?.[EFFECT_RECREATED_OPTION]) fireGained(effect, options);
}

/** A stack is one more application: the holder gains the effect again. */
function onUpdateEffect(
	effect: ActiveEffect,
	_changes: unknown,
	options?: Record<string, unknown>,
): void {
	if (options?.[STACKED_OPTION]) fireGained(effect, options);
}

function onDeleteEffect(
	effect: ActiveEffect,
	options?: Record<string, unknown>,
	userId?: string,
): void {
	takeBackEffectTempHp(effect, options, userId);
	if (!isActiveGm() || !(effect.parent instanceof Actor)) return;
	void dropToZeroOnDelete(
		effect,
		options,
		eventHeading('effectEnds', { name: effect.parent.name, effect: effect.name }),
	);
	if (replacedWithoutEnd(effect, options)) return;
	const holder = effect.parent;
	fireEvent('effectEnds', holder, { effectName: effect.name, effect: effect.name });
	if (effect.statuses?.has(STATUS_EFFECT_IDS.concentration)) fireEvent('loseConcentration', holder);
}

interface UseItemContext {
	targets?: Array<{ actor?: object | null } | null>;
	free?: FreeUseCause | null;
	/** With no card: where the lines of the use went. */
	eventHost?: EventHost;
}

function onUseItem(
	item: Parameters<typeof fireItemUseEvents>[0],
	card: EventHost,
	context?: UseItemContext,
) {
	const targets = (context?.targets ?? []).flatMap((target) =>
		target?.actor ? [target.actor] : [],
	);
	void fireItemUseEvents(
		item,
		targets,
		card ?? context?.eventHost ?? null,
		context?.free?.sparesForm,
	);
}

/** The ends go on the card whose Apply Damage was clicked. Damage on a miss is damage taken. */
function onDamageApplied(payload: {
	targetActor?: Actor | null;
	sourceActor?: Actor | null;
	card?: { id?: string | null; speaker?: ChatMessage['speaker'] } | null;
	isMiss?: boolean;
	isCritical?: boolean;
	damageTypes?: readonly string[];
	selfInflicted?: boolean;
}): void {
	const card = payload?.card ?? null;
	const target = (payload?.targetActor ?? null) as Parameters<typeof requestSaves>[1];
	if (payload?.isCritical && !payload.isMiss) void requestSaves(card, target, 'critReceived');
	tookDamage(target, {
		damageTypes: payload?.damageTypes,
		card,
		sourceUuid: payload?.sourceActor?.uuid ?? null,
	});
	if (payload?.isMiss || payload.selfInflicted) return;
	const dealer = card?.speaker
		? (ChatMessage.getSpeakerActor(card.speaker) ?? payload.sourceActor)
		: payload?.sourceActor;
	fireEvent('nextDamage', (dealer as Actor | null | undefined) ?? null, {}, card);
}

const ROLL_CARD_TYPES = new Set(['savingThrow', 'abilityCheck', 'skillCheck']);

/** A save or check card ends "until you make a roll" on the client that rolled it. */
function onCreateChatMessage(
	card: {
		id?: string | null;
		type?: string;
		author?: { id?: string } | null;
		speaker?: ChatMessage['speaker'];
	},
	_options: unknown,
	userId: string,
): void {
	if (userId !== game.user?.id || !ROLL_CARD_TYPES.has(card.type ?? '')) return;
	if (!card.speaker) return;
	const roller = (ChatMessage.getSpeakerActor(card.speaker) as Actor | null) ?? null;
	fireEvent('nextRoll', roller, {}, card);
}

function onRest(payload: { actor?: Actor | null }): void {
	fireEvent('rest', payload?.actor ?? null);
}

function onChargeChanged(payload: {
	actor?: Actor | null;
	previousValue?: number;
	newValue?: number;
}): void {
	if (Number(payload?.newValue) > Number(payload?.previousValue)) {
		fireEvent('chargeGained', payload.actor ?? null);
	}
}

let registered = false;

/**
 * The moments of Lasts Until. Turn, round, combat and time moments, and the
 * events that every client sees, are checked on the active GM. The events of
 * one client (an item use, damage, a rest, a charge) are checked there.
 */
export default function registerLastsUntilHooks(): void {
	if (registered) return;
	registered = true;

	on('nimbleCombatTurnStart', onTurn('turnStart'));
	on('nimbleCombatTurnEnd', onTurn('turnEnd'));
	on('nimbleCombatRoundStart', onRound('roundStart'));
	on('nimbleCombatRoundEnd', onRound('roundEnd'));
	on('updateCombat', onUpdateCombat);
	on('deleteCombat', onDeleteCombat);
	on('updateWorldTime', onWorldTime);
	on('updateActor', onUpdateActor);
	on('updateToken', onUpdateToken);
	on('createActiveEffect', onCreateEffect);
	on('updateActiveEffect', onUpdateEffect);
	on('deleteActiveEffect', onDeleteEffect);
	on(systemHookName('useItem'), onUseItem);
	on(systemHookName('damageApplied'), onDamageApplied);
	on('createChatMessage', onCreateChatMessage);
	on(systemHookName('rest'), onRest);
	on(systemHookName('chargePool.changed'), onChargeChanged);
}
