import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CoreHooks } from '../../../tests/fixtures/coreHooks.js';
import { registerActorTransformInActorsSidebar } from '../actorTransformInActorsSidebar.js';

describe('the Actors sidebar and a Form', () => {
	const render = vi.fn();
	let hooks: CoreHooks;

	beforeEach(() => {
		render.mockClear();
		hooks = new CoreHooks();
		vi.stubGlobal('Hooks', hooks);
		vi.stubGlobal('game', { actors: { render } });
		registerActorTransformInActorsSidebar();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	const form = { creature: { name: 'Owl' } };
	const events = ['createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect'];

	it.each(events)('is drawn again after %s of a Form', (event) => {
		hooks.call(event, { system: { form }, parent: { isToken: false } });

		expect(render).toHaveBeenCalledOnce();
	});

	it.each(events)('is not drawn again after %s of another effect', (event) => {
		hooks.call(event, { system: {}, parent: { isToken: false } });

		expect(render).not.toHaveBeenCalled();
	});

	it.each(events)('is not drawn again after %s on a token with its own Form', (event) => {
		hooks.call(event, { system: { form }, parent: { isToken: true } });

		expect(render).not.toHaveBeenCalled();
	});
});
