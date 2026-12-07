import { SYSTEM_ID } from '#system';
import { askActiveGm } from '#utils/askActiveGm.js';
import { type AttackActivation, deliveryOfAttack } from '#utils/damage/attackDelivery.js';
import {
	countedMarkTags,
	getToggledTargetTags,
	readToggledEffects,
} from '../actor/toggledEffects.js';
import { applyRecoveryToActorIfEligible } from './chargePoolRecover.js';
import { RECOVERY_DOMAIN_FLAG, RECOVERY_GIVEN_FLAG } from './chargePoolReroll.js';
import { getChargeConsumers } from './helpers.js';
import type { CharacterActorLike, ChargeRecoveryGiven } from './types.js';

const QUERY_NAME = `${SYSTEM_ID}.markedDeath`;

interface UsedItem {
	type?: string;
	actor?: unknown;
	rules?: unknown;
	system?: { activation?: AttackActivation };
}

interface TargetToken {
	actor?: { uuid?: string } | null;
}

/** What a recovery predicate reads of an attack: the first target and how it attacked. */
export function recoveryDomainOf(
	attacker: unknown,
	activation: AttackActivation | undefined,
	targets: readonly TargetToken[] | undefined,
	item: UsedItem | null,
): string[] {
	const target = targets?.[0]?.actor;
	const tags = [...getToggledTargetTags(attacker as never, target)];
	const delivery = deliveryOfAttack(activation, attacker as { type?: string } | null, item);
	if (target) tags.push(...countedMarkTags(attacker as never, delivery));
	const unique = [...new Set(tags)];
	return delivery ? [...unique, `attack:${delivery}`] : unique;
}

/** `activation` is the one the use was made with, when it differs from the item's own. */
export function itemUseRecoveryDomain(
	item: UsedItem,
	targets: readonly TargetToken[] | undefined,
	activation?: AttackActivation,
): string[] {
	return recoveryDomainOf(item.actor, activation ?? item.system?.activation, targets, item);
}

/** The pools a use of this item spends from. */
export function spentPoolIdsOf(item: unknown): Set<string> {
	const used = item as UsedItem | null;
	if (!used?.actor) return new Set();
	return new Set(
		getChargeConsumers(used.actor as CharacterActorLike, used as never).map(
			(consumer) => consumer.poolId,
		),
	);
}

/**
 * An Unarmed Strike has no item use, so its hit fires the recoveries here. The
 * flags go on its card, so that a reroll can follow them.
 */
export async function giveUnarmedHitRecovery(
	actor: CharacterActorLike,
	roll: { isMiss?: boolean; isCritical?: boolean },
	targets: readonly TargetToken[],
): Promise<Record<string, unknown>> {
	const domain = recoveryDomainOf(actor, { targets: { attackType: 'reach' } }, targets, null);
	const given: ChargeRecoveryGiven = [];
	if (!roll.isMiss) {
		const use = { domain };
		await applyRecoveryToActorIfEligible(actor, 'onHit', undefined, use, given);
		if (roll.isCritical) {
			await applyRecoveryToActorIfEligible(actor, 'onCriticalHit', undefined, use, given);
		}
	}
	return {
		[`flags.${SYSTEM_ID}.${RECOVERY_GIVEN_FLAG}`]: given,
		[`flags.${SYSTEM_ID}.${RECOVERY_DOMAIN_FLAG}`]: domain,
	};
}

function heroesWhoMarked(creatureUuid: string | undefined): Actor.Implementation[] {
	if (!creatureUuid) return [];
	return [...(game.actors ?? [])].filter(
		(actor) =>
			actor.type === 'character' &&
			Object.values(readToggledEffects(actor)).some(
				(entries) =>
					Array.isArray(entries) && entries.some((entry) => entry.actorUuid === creatureUuid),
			),
	);
}

/** Each hero who marked the creature gains, also from an attack of an ally. */
export async function giveMarkedDeathRecovery(
	creature: { uuid?: string | null },
	sourceItem: unknown,
): Promise<void> {
	const spent = spentPoolIdsOf(sourceItem);
	const source = (sourceItem as UsedItem | null)?.actor;
	const uuid = creature.uuid ?? undefined;
	for (const hero of heroesWhoMarked(uuid)) {
		const spentPoolIds = hero === source ? [...spent] : [];
		const domain = [...getToggledTargetTags(hero, { uuid })];
		if (hero.isOwner) {
			await applyRecoveryToActorIfEligible(hero, 'onMarkedDeath', undefined, {
				domain,
				spentPoolIds: new Set(spentPoolIds),
			});
			continue;
		}
		await askActiveGm(QUERY_NAME, { actorUuid: hero.uuid, domain, spentPoolIds });
	}
}

export function registerMarkedDeathQuery(): void {
	Hooks.once('init', () => {
		const queries = CONFIG.queries as unknown as Record<string, (data: never) => Promise<boolean>>;
		queries[QUERY_NAME] = async (data: {
			actorUuid: string;
			domain: string[];
			spentPoolIds: string[];
		}) => {
			const actor = fromUuidSync(data.actorUuid) as Actor.Implementation | null;
			await applyRecoveryToActorIfEligible(actor, 'onMarkedDeath', undefined, {
				domain: data.domain,
				spentPoolIds: new Set(data.spentPoolIds),
			});
			return true;
		};
	});
}
