import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (payload: unknown) => void;
let listeners: Map<number, { hook: string; fn: Listener }>;
let answer: ((hooks: typeof import('../../chat/cardOperations.js')) => void) | null = null;

const requestInterposeClaim = vi.fn(async (_payload: { messageId: string; entryId: string }) => {
	answer?.(await import('../../chat/cardOperations.js'));
	return true;
});
const releaseInterposeClaim = vi.fn(
	async (_payload: { messageId: string; entryId: string }) => true,
);

let claimInterpose: typeof import('../claimInterpose.js').claimInterpose;

// Setup loads this module through game.ts, so a hoisted vi.mock would miss it.
beforeAll(async () => {
	vi.resetModules();
	vi.doMock('../../incomingReactions/incomingAttackReactions.js', () => ({
		requestInterposeClaim,
		releaseInterposeClaimRequest: releaseInterposeClaim,
	}));
	({ claimInterpose } = await import('../claimInterpose.js'));
});

beforeEach(() => {
	listeners = new Map();
	let nextId = 0;
	vi.stubGlobal('Hooks', {
		on: (hook: string, fn: Listener) => {
			nextId += 1;
			listeners.set(nextId, { hook, fn });
			return nextId;
		},
		off: (_hook: string, id: number) => listeners.delete(id),
		callAll: (hook: string, payload: unknown) => {
			for (const each of [...listeners.values()]) if (each.hook === hook) each.fn(payload);
		},
	});
	requestInterposeClaim.mockClear();
	releaseInterposeClaim.mockClear();
	answer = null;
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

const callAll = (hook: string, payload: unknown) =>
	(Hooks as unknown as { callAll(hook: string, payload: unknown): void }).callAll(hook, payload);

describe('claimInterpose', () => {
	it('is granted when the GM grants this Interpose', async () => {
		answer = ({ CARD_REQUEST_GRANTED_HOOK }) =>
			callAll(CARD_REQUEST_GRANTED_HOOK, { messageId: 'm1', entryId: 'w1', userId: 'p' });

		expect(await claimInterpose('m1', 'w1')).toBe('granted');
		expect(requestInterposeClaim).toHaveBeenCalledWith({ messageId: 'm1', entryId: 'w1' });
		expect(listeners.size).toBe(0);
	});

	it('is refused when the GM refuses this Interpose', async () => {
		answer = ({ CARD_REQUEST_REJECTED_HOOK }) =>
			callAll(CARD_REQUEST_REJECTED_HOOK, {
				messageId: 'm1',
				entryId: 'w1',
				userId: 'p',
				reasonKey: 'NIMBLE.chat.incomingReactions.useFailed',
			});

		expect(await claimInterpose('m1', 'w1')).toBe('refused');
		expect(releaseInterposeClaim).not.toHaveBeenCalled();
	});

	it('has no answer when the GM does not answer this Interpose in time, and gives the claim back', async () => {
		vi.useFakeTimers();
		answer = ({ CARD_REQUEST_GRANTED_HOOK }) =>
			callAll(CARD_REQUEST_GRANTED_HOOK, { messageId: 'm1', entryId: 'other', userId: 'p' });

		const claiming = claimInterpose('m1', 'w1');
		await vi.advanceTimersByTimeAsync(10_000);

		expect(await claiming).toBe('noAnswer');
		expect(releaseInterposeClaim).toHaveBeenCalledWith({ messageId: 'm1', entryId: 'w1' });
	});
});
