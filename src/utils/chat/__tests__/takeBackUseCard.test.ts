import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const replaceCardEvent = vi.fn(async (_card: unknown, _id: string, _next: unknown) => true);
let host: { id: string; flags: Record<string, unknown> } | null = null;
let inline = true;

let takeBackUseCard: typeof import('../takeBackUseCard.js').takeBackUseCard;

// Setup loads these modules through game.ts, so a hoisted vi.mock would miss them.
beforeAll(async () => {
	vi.resetModules();
	vi.doMock('../cardEvents.js', async (importOriginal) => ({
		...(await importOriginal<object>()),
		replaceCardEvent,
	}));
	vi.doMock('../inlineUses.js', async (importOriginal) => ({
		...(await importOriginal<object>()),
		isInlineUse: () => inline,
		hostOfInlineUse: () => host,
	}));
	({ takeBackUseCard } = await import('../takeBackUseCard.js'));
});

beforeEach(() => {
	replaceCardEvent.mockClear();
	inline = true;
	host = {
		id: 'attack',
		flags: {
			nimble: {
				events: [
					{ id: 'freeUse.a', kind: 'freeUse', useId: 'use1' },
					{ id: 'interpose.b', kind: 'interpose' },
					{ id: 'freeUse.c', kind: 'freeUse', useId: 'use2' },
				],
			},
		},
	};
});

function useCard(id: string, canDelete = true) {
	return { id, delete: vi.fn(async () => undefined), canUserModify: () => canDelete };
}

describe('takeBackUseCard', () => {
	it('takes an Inline Use off its host card, with the line that heads it and no other line', async () => {
		const use = useCard('use1');

		await takeBackUseCard(use as never);

		expect(replaceCardEvent).toHaveBeenCalledTimes(1);
		expect(replaceCardEvent).toHaveBeenCalledWith(host, 'freeUse.a', null);
		expect(use.delete).toHaveBeenCalled();
	});

	it('deletes a use card of its own', async () => {
		inline = false;
		const use = useCard('own');

		await takeBackUseCard(use as never);

		expect(replaceCardEvent).not.toHaveBeenCalled();
		expect(use.delete).toHaveBeenCalled();
	});

	it('leaves a card of its own that this user cannot delete', async () => {
		inline = false;
		const use = useCard('own', false);

		await takeBackUseCard(use as never);

		expect(use.delete).not.toHaveBeenCalled();
	});

	it('does nothing with no card', async () => {
		await takeBackUseCard(null);

		expect(replaceCardEvent).not.toHaveBeenCalled();
	});
});
