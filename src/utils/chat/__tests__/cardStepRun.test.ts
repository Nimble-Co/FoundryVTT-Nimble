import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const giveWoundsFromCard = vi.fn(async () => {});
let mayClickStep: typeof import('../cardStepRun.js').mayClickStep;
let runCardStep: typeof import('../cardStepRun.js').runCardStep;

// The setup loads the step actions first, so the mock is set before a fresh import.
beforeAll(async () => {
	vi.resetModules();
	vi.doMock('../woundFromCard.js', () => ({ giveWoundsFromCard, appliedWounds: () => undefined }));
	({ mayClickStep, runCardStep } = await import('../cardStepRun.js'));
});

type TestGame = { user: object };

function card(targetOwned: boolean, isAuthor = false) {
	(game as unknown as TestGame).user = { ...(game as unknown as { user: object }).user, id: 'me' };
	vi.stubGlobal('fromUuidSync', () => ({ actor: { isOwner: targetOwned } }));
	return {
		author: { id: isAuthor ? 'me' : 'other' },
		system: {
			targets: ['Scene.s.Token.t'],
			activation: {
				effects: [
					{ id: 'w', type: 'wound', recipient: 'targets', amount: 1 },
					{ id: 'h', type: 'healing', healingType: 'healing', roll: { total: 4 } },
				],
			},
		},
		update: vi.fn(async () => {}),
		applyHealing: vi.fn(async () => {}),
		undoHealing: vi.fn(async () => {}),
	};
}

describe('card steps', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		(game as unknown as TestGame).user = { isGM: false };
	});
	afterEach(() => vi.unstubAllGlobals());

	it('lets a player who owns a target click a step on the targets', () => {
		expect(mayClickStep(card(true), 'targets')).toBe(true);
		expect(mayClickStep(card(false), 'targets')).toBe(false);
	});

	it('keeps a step on the user with the author and the GM', () => {
		expect(mayClickStep(card(true), 'self')).toBe(false);
		expect(mayClickStep(card(false, true), 'self')).toBe(true);
		(game as unknown as TestGame).user = { isGM: true };
		expect(mayClickStep(card(false), 'self')).toBe(true);
	});

	it('runs the step of the card that has the id', async () => {
		const use = card(false);
		await runCardStep(use, 'w');
		expect(giveWoundsFromCard).toHaveBeenCalledWith(use, expect.objectContaining({ id: 'w' }));

		await runCardStep(use, 'h');
		expect(use.applyHealing).toHaveBeenCalledWith(4, 'healing', 'h', undefined);
		await runCardStep(use, 'h', true);
		expect(use.undoHealing).toHaveBeenCalledWith('h');
	});
});
