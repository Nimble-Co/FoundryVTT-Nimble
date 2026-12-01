import {
	type ActorWithTokens,
	changedByOthers,
	syncTokenSizes,
} from '#utils/transformation/syncTokenSizes.js';

interface ChangedEffect {
	system: { form?: object | null };
	parent: ActorWithTokens | { getDependentTokens?: undefined } | null;
}

/**
 * Tokens also change size when the effect of a Form is added, changed or deleted by hand. Only the
 * client of the user who did it writes the size.
 */
export function registerFormTokenSizes(): void {
	const sync = ({ system, parent: actor }: ChangedEffect, userId: string) => {
		if (!system.form || !actor?.getDependentTokens) return;
		if (userId !== game.user?.id) {
			const id = String(actor.id);
			changedByOthers.add(id);
			queueMicrotask(() => changedByOthers.delete(id));
			return;
		}
		syncTokenSizes(actor).catch((error) =>
			console.error('Nimble | Could not change the size of the tokens of a Form.', error),
		);
	};
	Hooks.on('createActiveEffect', (effect, _options, userId) => {
		sync(effect as unknown as ChangedEffect, userId);
	});
	Hooks.on('updateActiveEffect', (effect, _changes, _options, userId) => {
		sync(effect as unknown as ChangedEffect, userId);
	});
	Hooks.on('deleteActiveEffect', (effect, _options, userId) => {
		sync(effect as unknown as ChangedEffect, userId);
	});
}
