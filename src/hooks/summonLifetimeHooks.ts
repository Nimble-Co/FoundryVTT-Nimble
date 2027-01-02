import {
	ACTOR_HP_PATHS,
	hasAnyActorChangeAt,
	hpBeforeUpdate,
} from '#utils/actor/actorHpChangePaths.js';
import { getActorHpValue } from '#utils/actor/actorResources.js';
import { isActiveGM } from '#utils/isActiveGM.ts';
import { endSummon } from '#utils/summons/summonCreature.js';
import summonDeath from '#utils/summons/summonDeath.js';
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

	Hooks.on(
		'updateActor',
		(actor: Actor.Implementation, changes: Record<string, unknown>, options: unknown) => {
			if (!isActiveGM() || !actor.id || actor.type === 'character') return;
			if (!hasAnyActorChangeAt(changes, [ACTOR_HP_PATHS.value])) return;
			if ((hpBeforeUpdate(options) ?? 1) > 0 && getActorHpValue(actor) === 0)
				void summonDeath(actor.id).catch((error) => console.error(error));
		},
	);
	Hooks.on(
		'updateCombatant',
		(combatant: Combatant.Implementation, changes: Record<string, unknown>) => {
			if (isActiveGM() && changes.defeated === true && combatant.actorId)
				void summonDeath(combatant.actorId).catch((error) => console.error(error));
		},
	);
	Hooks.on('deleteActiveEffect', (effect: EndedEffect) => {
		if (!isActiveGM()) return;
		const summonId = summonIdOfLifetime(effect);
		if (!summonId) return;

		const summoner = effect.parent as Parameters<typeof endSummon>[0] | undefined;
		if (!summoner) return;
		void endSummon(summoner, summonId);
	});
}
