import { SYSTEM_ID } from '#system';
import { NIMBLE_EFFECT_TYPE } from '../../models/activeEffect/nimbleEffectChoices.js';
import { applyEffectHere } from '../actor/applyEffectToActor.js';
import type { Moment } from '../lastsUntil/momentReached.js';

export const SUMMON_LIFETIME_FLAG = 'summonLifetime';

interface LifetimeHolder {
	uuid: string;
	name?: string | null;
	effects?: { get?(id: string): { update?(data: object): Promise<unknown> } | undefined };
}

/**
 * Puts the cast's ending on an effect, so the Lasts Until machinery runs it.
 *
 * Summon end conditions use the same vocabulary as every other duration in the system, so rather
 * than teaching the summon code to watch for combat ending, a rest or a recast, the cast carries
 * an effect that already ends at those moments. When the effect goes, so does the summon.
 *
 * The item is the effect's origin, so "until you use this again" can recognise the recast. It is
 * set after creation: applied with an origin, a second cast would fold into the first's effect,
 * and every cast needs its own.
 */
export async function startSummonLifetime(
	summoner: LifetimeHolder,
	summonId: string,
	sourceName: string,
	endConditions: readonly Moment[],
	sourceUuid = '',
): Promise<string | null> {
	if (!endConditions.length) return null;

	const applied = await applyEffectHere(
		summoner as never,
		{
			data: {
				name: sourceName,
				type: NIMBLE_EFFECT_TYPE,
				system: { lastsUntil: [...endConditions] },
				flags: { [SYSTEM_ID]: { [SUMMON_LIFETIME_FLAG]: summonId } },
				// Nothing on the summoner changes: the effect exists to be ended.
				changes: [],
			},
		} as never,
	);

	const id = applied?.effectUuid.split('.').pop() ?? '';
	if (!id) return null;
	if (sourceUuid) await summoner.effects?.get?.(id)?.update?.({ origin: sourceUuid });
	return id;
}

/** The cast an ended effect was keeping alive, when it was keeping one. */
export function summonIdOfLifetime(effect: {
	flags?: Record<string, Record<string, unknown> | undefined>;
}): string | null {
	const stored = effect.flags?.[SYSTEM_ID]?.[SUMMON_LIFETIME_FLAG];
	return typeof stored === 'string' && stored !== '' ? stored : null;
}
