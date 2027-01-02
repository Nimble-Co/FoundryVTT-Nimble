import type { SummonDefinition } from '#utils/summons/summonRules.js';
import type { HeroActorLike } from './heroSource.ts';

export function summonedCount(actor: HeroActorLike, identifier: string): number {
	return actor.activeSummons
		.filter((summon) => summon.summonIdentifier === identifier)
		.reduce((total, summon) => total + summon.count + (summon.pendingCount ?? 0), 0);
}

/** A summon at its cap has nothing left to call, so it leaves the list until a cast ends. */
export function roomToSummon(actor: HeroActorLike, summon: SummonDefinition): boolean {
	return (
		summon.resolvedMax === null || summonedCount(actor, summon.identifier) < summon.resolvedMax
	);
}
