import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UseItemNode } from '#types/effectTree.js';
import { type InlineUseFixture, inlineUseFixture } from '../../../../tests/fixtures/inlineUse.js';
import { unidentifiedRing } from '../../../../tests/fixtures/unidentifiedObject.js';
import { itemStepUsed, useItemFromCard } from '../useItemFromCard.js';

type Globals = Record<string, any>;
const globals = globalThis as Globals;

const STING = { identifier: 'sting', name: 'Sting', img: null, uuid: null };

function step(fields: Partial<UseItemNode> = {}): UseItemNode {
	return {
		id: 'sting-step',
		type: 'useItem',
		items: [STING],
		when: 'button',
		text: 'If the creature is in your space',
		freeOf: ['action'],
		noTempHp: false,
		parentContext: null,
		parentNode: null,
		...fields,
	};
}

function setup({ author = 'player', flags = {} as Record<string, unknown> } = {}) {
	const sting = {
		id: 'sting',
		uuid: 'Item.sting',
		name: 'Sting',
		type: 'feature',
		system: { identifier: 'sting' },
	};
	const finish = vi.fn(async () => null);
	const actor = {
		uuid: 'Actor.hero',
		effects: [],
		items: [sting],
		prepareItemUse: vi.fn(async (_id: string, options: { onUsed(): void }) => ({
			finish: async () => {
				options.onUsed();
				return finish();
			},
		})),
	};
	const gaze = { uuid: 'Item.gaze', name: 'Venomous Gaze', actor };
	globals.fromUuidSync = (uuid: string) => (uuid === gaze.uuid ? gaze : null);
	const card = {
		id: 'card',
		author: { id: author },
		flags: { nimble: { itemUuid: gaze.uuid, ...flags } } as Record<string, any>,
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes))
				foundry.utils.setProperty(card, path, value);
		}),
	};
	return { actor, card, finish };
}

let saved: Record<string, unknown>;

beforeEach(() => {
	saved = { fromUuidSync: globals.fromUuidSync, user: globals.game.user };
	globals.game.user = { id: 'player', isGM: false };
	vi.mocked(ui.notifications!.warn).mockClear();
});

afterEach(() => {
	globals.fromUuidSync = saved.fromUuidSync;
	globals.game.user = saved.user;
});

describe('a Use an Item button on a card', () => {
	it('uses the item as a free use of the card, and can be used once', async () => {
		const { actor, card } = setup();

		expect(await useItemFromCard(card, step())).toBe(true);

		expect(actor.prepareItemUse).toHaveBeenCalledWith('sting', {
			free: {
				of: ['action'],
				reason: { key: 'NIMBLE.useItemStep.reason', data: { feature: 'Venomous Gaze' } },
				host: { cardId: 'card' },
			},
			useChain: ['Item.gaze'],
			onUsed: expect.any(Function),
		});
		expect(itemStepUsed(card, 'sting-step')).toBe(true);
		expect(await useItemFromCard(card, step())).toBe(false);
		expect(actor.prepareItemUse).toHaveBeenCalledTimes(1);
	});

	it('names the unidentified object of the card by its unidentified name on the card of the use', async () => {
		const { actor, card } = setup();
		const ring = { ...unidentifiedRing(), uuid: 'Item.gaze', actor };
		globals.fromUuidSync = () => ring;

		await useItemFromCard(card, step());

		expect(actor.prepareItemUse).toHaveBeenCalledWith(
			'sting',
			expect.objectContaining({
				free: expect.objectContaining({
					reason: { key: 'NIMBLE.useItemStep.reason', data: { feature: 'Plain Ring' } },
				}),
			}),
		);
	});

	it('leaves the button when the player cancels', async () => {
		const { actor, card } = setup();
		actor.prepareItemUse.mockResolvedValueOnce(null as never);

		expect(await useItemFromCard(card, step())).toBe(false);

		expect(itemStepUsed(card, 'sting-step')).toBe(false);
	});

	it('spends the action of the item, on its own card, when the step is not free of it', async () => {
		const { actor, card } = setup();

		await useItemFromCard(card, step({ freeOf: ['uses'], noTempHp: true }));

		expect(actor.prepareItemUse).toHaveBeenCalledWith('sting', {
			free: {
				of: ['uses'],
				reason: { key: 'NIMBLE.useItemStep.reason', data: { feature: 'Venomous Gaze' } },
				spendsAction: true,
				noTempHp: true,
			},
			useChain: ['Item.gaze'],
			onUsed: expect.any(Function),
		});
	});

	it('can be used by a GM, and not by another player', async () => {
		const { actor, card } = setup({ author: 'other' });

		expect(await useItemFromCard(card, step())).toBe(false);
		expect(actor.prepareItemUse).not.toHaveBeenCalled();

		globals.game.user = { id: 'gm', isGM: true };
		expect(await useItemFromCard(card, step())).toBe(true);
	});

	it('stops with a reason when the chain of the card comes back to the item', async () => {
		const { actor, card } = setup({ flags: { useChain: ['Item.sting'] } });

		expect(await useItemFromCard(card, step())).toBe(false);

		expect(actor.prepareItemUse).not.toHaveBeenCalled();
		expect(vi.mocked(ui.notifications!.warn).mock.calls[0]?.[0]).toBe(
			'Venomous Gaze: Sting is already part of this use.',
		);
	});
});

describe('on an Inline Use', () => {
	let fixture: InlineUseFixture | undefined;

	afterEach(() => fixture?.restore());

	it('marks the step used in the use, on its host card', async () => {
		const { card } = setup();
		fixture = inlineUseFixture({ type: 'feature', flags: card.flags });
		globals.game.user = { id: 'gm', isGM: true };

		expect(await useItemFromCard(fixture.use, step())).toBe(true);

		expect(fixture.stored().flags.nimble.usedItemSteps).toEqual({ 'sting-step': true });
		expect(itemStepUsed(fixture.use, 'sting-step')).toBe(true);
	});

	it('puts the use on the same host card, also when the step is not free of the action', async () => {
		const { actor, card } = setup();
		fixture = inlineUseFixture({ type: 'feature', flags: card.flags });
		globals.game.user = { id: 'gm', isGM: true };

		await useItemFromCard(fixture.use, step({ freeOf: ['uses'] }));

		const [, options] = actor.prepareItemUse.mock.calls[0] as unknown as [
			string,
			{ free: { host?: unknown; spendsAction?: boolean } },
		];
		expect(options.free).toMatchObject({ host: { cardId: 'inlineUse' }, spendsAction: true });
	});
});
