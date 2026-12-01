import { type ActorWithTokens, syncTokenSizes } from '../utils/transformation/syncTokenSizes.js';

interface FormEffect {
	system: { form?: object | null };
	parent: ActorWithTokens | { getDependentTokens?: undefined } | null;
}

/**
 * The tokens have the size of the Form also when its effect is deleted, changed or added by hand. Only
 * the client of the user who did it writes the size.
 */
export function registerFormTokenSizes(): void {
	const sync = ({ system, parent: actor }: FormEffect, userId: string) => {
		if (userId !== game.user?.id || !system.form || !actor?.getDependentTokens) return;
		syncTokenSizes(actor).catch((error) =>
			console.error('Nimble | Could not change the size of the tokens of a Form.', error),
		);
	};
	Hooks.on('createActiveEffect', (effect, _options, userId) => {
		sync(effect as unknown as FormEffect, userId);
	});
	Hooks.on('updateActiveEffect', (effect, _changes, _options, userId) => {
		sync(effect as unknown as FormEffect, userId);
	});
	Hooks.on('deleteActiveEffect', (effect, _options, userId) => {
		sync(effect as unknown as FormEffect, userId);
	});
}
