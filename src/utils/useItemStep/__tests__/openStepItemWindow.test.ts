import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setUserIsGm, unidentifiedRing } from '../../../../tests/fixtures/unidentifiedObject.js';

const opened = vi.fn();
let openStepItemWindow: typeof import('../openStepItemWindow.js').openStepItemWindow;

beforeEach(async () => {
	opened.mockClear();
	vi.resetModules();
	vi.doMock('#documents/dialogs/ChoiceDialog.svelte.js', () => ({
		default: class {
			promise = Promise.resolve('ring');

			constructor(_actor: unknown, options: unknown) {
				opened(options);
			}

			async render() {}
		},
	}));
	({ openStepItemWindow } = await import('../openStepItemWindow.js'));
});

afterEach(() => {
	vi.doUnmock('#documents/dialogs/ChoiceDialog.svelte.js');
	vi.resetModules();
});

describe('the window that asks which item a step uses', () => {
	it.each([
		{ user: 'a player', isGM: false, name: 'Plain Ring' },
		{ user: 'the GM', isGM: true, name: 'Ring of Flight' },
	])('names an unidentified object as $user sees it', async ({ isGM, name }) => {
		setUserIsGm(isGM);
		const ring = { ...unidentifiedRing(), id: 'ring', uuid: 'Item.ring' };

		const picked = await openStepItemWindow({ ...ring, actor: null } as never, [ring] as never);

		expect(picked).toBe(ring);
		expect(opened).toHaveBeenCalledWith(
			expect.objectContaining({
				title: name,
				data: expect.objectContaining({
					title: name,
					items: [expect.objectContaining({ id: 'ring', name })],
				}),
			}),
		);
	});
});
