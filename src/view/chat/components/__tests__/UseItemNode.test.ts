import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { SYSTEM_ID } from '#system';
import type { EffectNode } from '#types/effectTree.js';
import { getRelevantNodes } from '../../../dataPreparationHelpers/effectTree/getRelevantNodes.js';
import ItemCardEffectsTestHarness from './ItemCardEffects.testHarness.svelte';

function step(fields: Record<string, unknown> = {}) {
	return {
		id: 'sting-step',
		type: 'useItem',
		items: [{ identifier: 'sting', name: 'Sting', img: 'sting.webp', uuid: null }],
		when: 'button',
		text: 'If the creature is in your space',
		freeOf: ['action'],
		noTempHp: false,
		parentNode: null,
		parentContext: null,
		...fields,
	} as EffectNode;
}

const sting = {
	id: 'sting',
	uuid: 'Item.sting',
	name: 'Sting',
	type: 'feature',
	system: { identifier: 'sting' },
};
const actor = {
	uuid: 'Actor.hero',
	effects: [],
	items: [sting],
	prepareItemUse: vi.fn(async (_id: string, options: { onUsed(): void }) => ({
		finish: async () => {
			options.onUsed();
			return null;
		},
	})),
};

function message(node: EffectNode, flags: Record<string, unknown> = {}) {
	const card = {
		id: 'message-1',
		author: { id: 'player' },
		flags: { [SYSTEM_ID]: { itemUuid: 'Item.gaze', ...flags } },
		effectNodes: getRelevantNodes([node], []),
		system: { targets: [], activation: { effects: [node] } },
		update: vi.fn(async () => undefined),
		reactive: null as unknown,
	};
	card.reactive = card;
	return card;
}

let previousUser: unknown;

beforeEach(() => {
	const g = globalThis as unknown as { game: { user: unknown } };
	previousUser = g.game.user;
	g.game.user = { id: 'player', isGM: false };
	vi.stubGlobal(
		'fromUuidSync',
		vi.fn((uuid: string) => (uuid === 'Item.gaze' ? { uuid, name: 'Venomous Gaze', actor } : null)),
	);
});

afterEach(() => {
	(globalThis as unknown as { game: { user: unknown } }).game.user = previousUser;
	vi.unstubAllGlobals();
});

describe('UseItemNode on the card', () => {
	it('shows the item, its text and a Use button that uses it once', async () => {
		const card = message(step());
		render(ItemCardEffectsTestHarness, { props: { messageDocument: card } });

		expect(screen.getByText('Sting')).toBeTruthy();
		expect(screen.getByText('If the creature is in your space')).toBeTruthy();
		await fireEvent.click(screen.getByRole('button', { name: /Use/ }));

		await waitFor(() =>
			expect(card.update).toHaveBeenCalledWith({
				[`flags.${SYSTEM_ID}.usedItemSteps.sting-step`]: true,
			}),
		);
	});

	it('shows that it was used, with no button', () => {
		render(ItemCardEffectsTestHarness, {
			props: { messageDocument: message(step(), { usedItemSteps: { 'sting-step': true } }) },
		});

		expect(screen.getByText('Used')).toBeTruthy();
		expect(screen.queryByRole('button', { name: /Use/ })).toBeNull();
	});

	it('names each item when the player can choose one', () => {
		const items = [
			{ identifier: 'wolf', name: 'Wolf', img: null, uuid: null },
			{ identifier: 'bear', name: 'Bear', img: null, uuid: null },
		];
		render(ItemCardEffectsTestHarness, { props: { messageDocument: message(step({ items })) } });

		expect(screen.getByText('One of Wolf, Bear')).toBeTruthy();
	});

	it('shows a step before the card only with its text, and with no button', () => {
		render(ItemCardEffectsTestHarness, {
			props: { messageDocument: message(step({ when: 'beforeCard', text: 'In a straight line' })) },
		});

		expect(screen.getByText('In a straight line')).toBeTruthy();
		expect(screen.queryByRole('button', { name: /Use/ })).toBeNull();
	});

	it('shows nothing for a step before the card with no text', () => {
		render(ItemCardEffectsTestHarness, {
			props: { messageDocument: message(step({ when: 'beforeCard', text: '' })) },
		});

		expect(screen.queryByText('Sting')).toBeNull();
	});
});
