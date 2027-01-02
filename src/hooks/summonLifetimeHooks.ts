import { isActiveGM } from '#utils/isActiveGM.ts';
import { endSummon } from '#utils/summons/summonCreature.js';
import { summonIdOfLifetime } from '#utils/summons/summonLifetime.js';

interface EndedEffect {
	parent?: unknown;
	flags?: Record<string, Record<string, unknown> | undefined>;
}

let registered = false;

/**
 * Ends a cast when the effect carrying its ending goes.
 *
 * The Lasts Until machinery already decides when that is, so shadow minions leave the moment
 * combat ends without the summon code watching for it. One client does the work: the effect is
 * deleted everywhere, so without this guard every GM would race to delete the same tokens.
 */
export default function registerSummonLifetimeHooks(): void {
	if (registered) return;
	registered = true;

	Hooks.on('deleteActiveEffect', (effect: EndedEffect) => {
		if (!isActiveGM()) return;
		const summonId = summonIdOfLifetime(effect);
		if (!summonId) return;

		const summoner = effect.parent as Parameters<typeof endSummon>[0] | undefined;
		if (!summoner) return;
		void endSummon(summoner, summonId);
	});
}
