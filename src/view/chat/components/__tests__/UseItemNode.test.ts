import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { useItemActions } from '#stepKinds/useItem/useItemActions.js';
import { SYSTEM_ID } from '#system';
import type { EffectNode, UseItemNode } from '#types/effectTree.js';
import { unidentifiedRing } from '../../../../../tests/fixtures/unidentifiedObject.js';
import { asPlayer, effectCard } from './effectCard.js';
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
	return effectCard(node, { flags: { itemUuid: 'Item.gaze', ...flags } });
}

const { system: ringSystem, ...ringData } = unidentifiedRing();
const ring = {
	...ringData,
	id: 'ring',
	uuid: 'Item.ring',
	system: { ...ringSystem, identifier: 'ring' },
};
const PACK_RING = 'Compendium.nimble.nimble-items.Item.ring';
const ringRef = { identifier: 'ring', name: 'Ring of Flight', img: null, uuid: PACK_RING };

const documents: Record<string, object> = {
	'Item.gaze': { uuid: 'Item.gaze', name: 'Venomous Gaze', actor },
	'Item.pouch': { uuid: 'Item.pouch', name: 'Pouch', actor: { ...actor, items: [sting, ring] } },
	'Scene.a.Token.foe': { actor: { uuid: 'Actor.foe', name: 'Foe', isOwner: true } },
	[PACK_RING]: { uuid: PACK_RING, name: 'Ring of Flight', testUserPermission: () => true },
};

asPlayer((uuid) => documents[uuid] ?? null);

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

	it('has no Use button for the owner of a target, who does not use the item', () => {
		const card = effectCard(step(), {
			flags: { itemUuid: 'Item.gaze' },
			targets: ['Scene.a.Token.foe'],
		});
		card.author.id = 'other';
		render(ItemCardEffectsTestHarness, { props: { messageDocument: card } });

		expect(screen.getByText('Sting')).toBeTruthy();
		expect(screen.queryByRole('button', { name: /Use/ })).toBeNull();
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

	it('names an unidentified object by its unidentified name, with no link to the real item', () => {
		const card = message(step({ items: [ringRef] }), { itemUuid: 'Item.pouch' });
		const { container } = render(ItemCardEffectsTestHarness, { props: { messageDocument: card } });

		expect(screen.getByText('Plain Ring').closest('a, button, [data-uuid]')).toBeNull();
		expect(container.innerHTML).not.toContain('Ring of Flight');
	});

	it('names an unidentified object by its unidentified name among several items and in a chip', () => {
		const stingRef = { identifier: 'sting', name: 'Sting', img: null, uuid: null };
		const node = step({ items: [stingRef, ringRef] });
		const card = message(node, { itemUuid: 'Item.pouch' });
		render(ItemCardEffectsTestHarness, { props: { messageDocument: card } });

		expect(screen.getByText('One of Sting, Plain Ring')).toBeTruthy();
		expect(useItemActions.chipName?.(node as UseItemNode, card, {} as never)).toBe(
			'Sting, Plain Ring',
		);
	});
});
