import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerFormInActorsSidebar } from '../formInActorsSidebar.js';

type Handler = (effect: object) => void;

describe('the Actors sidebar and a Form', () => {
	const render = vi.fn();
	const handlers = new Map<string, Handler>();

	beforeEach(() => {
		render.mockClear();
		handlers.clear();
		// Core's `on` reads `this`, so it throws when it is called without `Hooks`.
		class CoreHooks {
			#id = 1;
			on(name: string, handler: Handler) {
				handlers.set(name, handler);
				return this.#id++;
			}
		}
		vi.stubGlobal('Hooks', new CoreHooks());
		vi.stubGlobal('game', { actors: { render } });
		registerFormInActorsSidebar();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	const form = { creature: { name: 'Owl' } };
	const events = ['createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect'];

	it.each(events)('is drawn again after %s of a Form', (event) => {
		handlers.get(event)?.({ system: { form }, parent: { isToken: false } });

		expect(render).toHaveBeenCalledOnce();
	});

	it.each(events)('is not drawn again after %s of another effect', (event) => {
		handlers.get(event)?.({ system: {}, parent: { isToken: false } });

		expect(render).not.toHaveBeenCalled();
	});

	it.each(events)('is not drawn again after %s on a token with its own Form', (event) => {
		handlers.get(event)?.({ system: { form }, parent: { isToken: true } });

		expect(render).not.toHaveBeenCalled();
	});
});
