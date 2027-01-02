import {
	consumeOnResolvedItemUse,
	validateItemChargeConsumption,
} from '#utils/chargePool/chargePoolConsume.js';
import { notifyChargeFailure } from '#utils/chargePool/notifyChargeFailure.js';
import createSummonPools from './createSummonPools.js';
import summonCreature, { endSummon } from './summonCreature.js';
import type { SummonDefinition } from './summonRules.js';

interface SummoningItem {
	uuid: string;
	name?: string | null;
}

interface SummoningActor {
	id?: string | null;
	getRollData?(): Record<string, unknown>;
	getFlag?(scope: string, key: string): unknown;
	setFlag?(scope: string, key: string, value: unknown): Promise<unknown>;
	system?: { summons?: SummonDefinition[] };
	items: { get(id: string): SummoningItem | undefined };
}

/**
 * Starts a summon that has no activation step, and spends its use.
 *
 * A spell or Stompy already summons from its card. A friend does not: the row brings the
 * creature in, then spends the charge, and puts the charge back by ending the cast when the
 * spend does not land.
 */
export default async function beginSummon(
	actor: SummoningActor,
	itemId: string,
	{ repeat = false } = {},
): Promise<void> {
	const item = actor.items.get(itemId);
	const definition = actor.system?.summons?.find((summon) => summon.sourceId === itemId);
	if (!item || !definition) return;
	const { presence, broughtIn } = definition.rules;
	if (presence === 'abstracted' || broughtIn === 'permanent') return;

	const check = validateItemChargeConsumption(item as Item);
	const waived = repeat && check.failure?.code === 'insufficientCharges';
	if (!check.ok && !waived) {
		if (check.failure) notifyChargeFailure(item.name ?? '', check.failure);
		return;
	}

	const cast = await summonCreature({
		summoner: actor,
		usePools: createSummonPools(definition, {
			...actor.getRollData?.(),
			castManaSpent: 0,
			upcastSteps: 0,
		}),
		definition,
		sourceUuid: item.uuid,
		sourceName: item.name || definition.source,
		count: 1,
	});
	if (!cast || waived) return;

	const spent = await consumeOnResolvedItemUse(item as Item);
	if (!spent.ok) {
		await endSummon(actor, cast.id);
		if (spent.failure) notifyChargeFailure(item.name ?? '', spent.failure);
	}
}
