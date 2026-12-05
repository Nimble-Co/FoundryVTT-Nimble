import type { DefendCardLike, DefendReactor } from '#types/defend.d.ts';
import { STATUS_EFFECT_IDS } from '../../config/registerConditionsConfig.js';
import { hasWorkingCondition } from '../actor/dormantConditions.js';
import { cannotUseReason } from '../heroicActions/cannotUse.js';
import type { HeroicReactionKey } from '../incomingReactions/heroicActions.js';
import type { IncomingReactionEntry } from '../incomingReactions/incomingReactionEntry.js';
import { cardTakesDefends, damageAppliedTo, defendFor } from './defendRecords.js';
import { ownInterposeRule, ownInterposeStopped } from './ownInterpose.js';

function tokenActor(uuid: string): Actor.Implementation | null {
	return ((fromUuidSync(uuid) as TokenDocument | null)?.actor ??
		null) as Actor.Implementation | null;
}

/** The creature that made the attack on the card. */
export function speakerActorOf(card: DefendCardLike): Actor.Implementation | null {
	const speaker = card.speaker;
	if (!speaker) return null;
	const scene = speaker.scene ? game.scenes?.get(speaker.scene) : null;
	const token = speaker.token ? scene?.tokens.get(speaker.token) : null;
	return (token?.actor ??
		(speaker.actor ? game.actors?.get(speaker.actor) : null) ??
		null) as Actor.Implementation | null;
}

/** Latched On: "Your attacks can't miss or be defended/Interposed against." */
export function attackCannotBeDefended(card: DefendCardLike): boolean {
	return hasWorkingCondition(speakerActorOf(card), STATUS_EFFECT_IDS.latched);
}

/**
 * Every hero who can react to this card, in target order. A hero is either a
 * target (Defend) or holds an unused Interpose offer for an ally, or both.
 */
export function defendReactors(card: DefendCardLike): DefendReactor[] {
	const system = card.system as {
		targets?: string[];
		isMiss?: boolean;
		totalDamage?: number;
		incomingReactions?: IncomingReactionEntry[];
	};
	if (!cardTakesDefends(system) || system.isMiss === true) return [];
	// A minion group card stores its total; every member missed when it is 0.
	if (typeof system.totalDamage === 'number' && system.totalDamage <= 0) return [];

	const applied = damageAppliedTo(system);
	const reactors = new Map<string, DefendReactor>();
	const reactorFor = (actor: Actor.Implementation) => {
		const key = actor.uuid ?? actor.id ?? '';
		let reactor = reactors.get(key);
		if (!reactor) {
			reactor = { actor, targetTokenUuid: null, interposes: [], defend: null };
			reactors.set(key, reactor);
		}
		return reactor;
	};

	for (const uuid of system.targets ?? []) {
		const actor = tokenActor(uuid);
		if (actor?.type !== 'character') continue;
		const defend = defendFor(system, uuid);
		if (applied.has(uuid) && !defend) continue;
		const reactor = reactorFor(actor);
		reactor.targetTokenUuid ??= uuid;
		reactor.defend ??= defend;
	}

	for (const entry of system.incomingReactions ?? []) {
		if (entry.kind !== 'redirectToSelf' || entry.used) continue;
		if (!entry.targetTokenUuid || applied.has(entry.targetTokenUuid)) continue;
		if (!(system.targets ?? []).includes(entry.targetTokenUuid)) continue;
		const actor = fromUuidSync(entry.actorUuid) as Actor.Implementation | null;
		if (actor?.type !== 'character') continue;
		reactorFor(actor).interposes.push(entry);
	}

	return [...reactors.values()];
}

/** Whether this user may react for the hero: the GM, or an owner. */
export function canReactFor(actor: Actor.Implementation): boolean {
	return game.user?.isGM === true || actor.isOwner === true;
}

/** Why the hero cannot react at all: a Cannot use rule stops every way the hero has. Null when one is open. */
export function reactorCannotUseReason(reactor: DefendReactor): string | null {
	const ways: HeroicReactionKey[] = [
		...(reactor.interposes.length > 0 ? (['interpose'] as const) : []),
		...(reactor.targetTokenUuid ? (['defend'] as const) : []),
	];
	if (ways.length === 0) return null;
	if (ways.some((way) => cannotUseReason(reactor.actor, [way]) === null)) return null;
	const ownRowOpen = reactor.interposes.some((entry) => {
		const rule = ownInterposeRule(reactor.actor, entry);
		return !!rule && ownInterposeStopped(reactor.actor, rule) === null;
	});
	return ownRowOpen ? null : cannotUseReason(reactor.actor, ways);
}
