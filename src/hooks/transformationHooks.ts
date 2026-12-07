import { everyActor } from '#utils/actor/everyActor.js';
import { holdsForm } from '#utils/transformation/currentForm.js';
import { repairTransformation } from '#utils/transformation/endTransformation.js';
import type { TransformedActor } from '#utils/transformation/finishEnds.js';
import { changedByOthers } from '#utils/transformation/syncTokenSizes.js';

interface ChangedEffect {
	system: object;
	parent: TransformedActor | { getDependentTokens?: undefined } | null;
}

const repair = (actor: TransformedActor) =>
	repairTransformation(actor).catch((error) =>
		console.error('Nimble | Could not finish the change of a Form.', error),
	);

/** A GM repairs each actor. A player repairs their own world actors; the GM has the unlinked tokens. */
function actorsToRepair(): Iterable<Actor> {
	if (game.user?.isGM) return everyActor();
	return [...((game.actors ?? []) as Iterable<Actor>)].filter((actor) => actor.isOwner);
}

/**
 * A Form ends when its effect is deleted, turned off or expires, by any path. The client of the user
 * who made that change finishes the end. It also gives the tokens their size when a Form starts.
 * When the world is ready, each client finishes the ends that stopped on the actors it can change.
 */
export function registerTransformationHooks(): void {
	const onChange = (effect: ChangedEffect, userId: string) => {
		const actor = effect.parent;
		if (!holdsForm(effect) || !actor?.getDependentTokens) return;
		if (userId !== game.user?.id) {
			const id = String(actor.id);
			changedByOthers.add(id);
			queueMicrotask(() => changedByOthers.delete(id));
			return;
		}
		void repair(actor);
	};
	Hooks.on('createActiveEffect', (effect, _options, userId) => {
		onChange(effect as unknown as ChangedEffect, userId);
	});
	Hooks.on('updateActiveEffect', (effect, _changes, _options, userId) => {
		onChange(effect as unknown as ChangedEffect, userId);
	});
	Hooks.on('deleteActiveEffect', (effect, _options, userId) => {
		onChange(effect as unknown as ChangedEffect, userId);
	});
	Hooks.once('ready', () => {
		for (const actor of actorsToRepair()) void repair(actor as unknown as TransformedActor);
	});
}
