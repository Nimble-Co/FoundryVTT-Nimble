import { SYSTEM_ID } from '#system';
import { NIMBLE_EFFECT_TYPE } from '../../models/activeEffect/nimbleEffectChoices.js';
import { applyEffectHere } from '../actor/applyEffectToActor.js';
import type { Moment } from '../lastsUntil/momentReached.js';

export const SUMMON_LIFETIME_FLAG = 'summonLifetime';

interface LifetimeHolder {
	uuid: string;
	name?: string | null;
}

/**
 * Puts the cast's ending on an effect, so the Lasts Until machinery runs it.
 *
 * Summon end conditions use the same vocabulary as every other duration in the system, so rather
 * than teaching the summon code to watch for combat ending, a rest or a recast, the cast carries
 * an effect that already ends at those moments. When the effect goes, so does the summon.
 *
 * The effect carries no origin on purpose. With one, a second cast would fold into the first's
 * effect, and the used-again event, run after the card posts, would end the new cast's own
 * effect. A recast is ended by summonCreature instead.
 */
export async function startSummonLifetime(
	summoner: LifetimeHolder,
	summonId: string,
	sourceName: string,
	endConditions: readonly Moment[],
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
	return id.length > 0 ? id : null;
}

/** The cast an ended effect was keeping alive, when it was keeping one. */
export function summonIdOfLifetime(effect: {
	flags?: Record<string, Record<string, unknown> | undefined>;
}): string | null {
	const stored = effect.flags?.[SYSTEM_ID]?.[SUMMON_LIFETIME_FLAG];
	return typeof stored === 'string' && stored !== '' ? stored : null;
}
