import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import ApplyEffectNodeConfig from './ApplyEffectNodeConfig.testHarness.svelte';

function makeItem() {
	const list = [
		{ id: 'fx', name: 'Taunted', transfer: false, sheet: { render: vi.fn() } },
		{ id: 'passive', name: 'Passive', transfer: true, sheet: { render: vi.fn() } },
		{ id: 'blank', name: 'Face Me!', img: 'face.svg', transfer: false, sheet: { render: vi.fn() } },
	];
	const effects = {
		get: (id: string) => list.find((effect) => effect.id === id),
		has: (id: string) => list.some((effect) => effect.id === id),
		[Symbol.iterator]: () => list[Symbol.iterator](),
	};
	return {
		id: 'item1',
		name: 'Face Me!',
		img: 'face.svg',
		effects,
		update: vi.fn(async () => undefined),
		createEmbeddedDocuments: vi.fn(async () => [{ id: 'new' }]),
		deleteEmbeddedDocuments: vi.fn(async () => []),
	};
}

function node(fields: Record<string, unknown> = {}) {
	return {
		id: 'n1',
		type: 'applyEffect',
		effectId: 'fx',
		recipient: 'targets',
		tempHealingNodeId: null,
		parentNode: null,
		parentContext: null,
		...fields,
	};
}

describe('ApplyEffectNodeConfig', () => {
	it('lists the effects that stay on the item, and opens the chosen one', async () => {
		const document = makeItem();
		const applyNode = node();
		render(ApplyEffectNodeConfig, {
			props: { document, effects: [applyNode] } as never,
		});

		const options = screen.getAllByRole('option').map((option) => option.textContent?.trim());
		expect(options).toEqual(['No effect', 'Face Me!', 'Taunted', 'New effect']);
		await fireEvent.click(screen.getByRole('button', { name: 'Edit the effect' }));
		expect(document.effects.get('fx')?.sheet.render).toHaveBeenCalledWith(true);
	});

	it('creates a new effect on the item and points the node at it', async () => {
		const document = makeItem();
		const applyNode = node({ effectId: null });
		render(ApplyEffectNodeConfig, {
			props: { document, effects: [applyNode] } as never,
		});

		await fireEvent.change(screen.getByRole('combobox'), { target: { value: '__new' } });

		await waitFor(() =>
			expect(document.update).toHaveBeenCalledWith({
				'system.activation.effects': [expect.objectContaining({ effectId: 'new' })],
			}),
		);
		expect(document.createEmbeddedDocuments).toHaveBeenCalledWith('ActiveEffect', [
			{ name: 'Face Me!', img: 'face.svg', type: 'nimble', transfer: false },
		]);
	});

	it('deletes the effect it moves off when no node uses it and the author did not change it', async () => {
		const document = makeItem();
		render(ApplyEffectNodeConfig, {
			props: { document, effects: [node({ effectId: 'blank' })] } as never,
		});

		await fireEvent.change(screen.getByRole('combobox'), { target: { value: 'fx' } });

		await waitFor(() =>
			expect(document.deleteEmbeddedDocuments).toHaveBeenCalledWith('ActiveEffect', ['blank']),
		);
	});

	it('keeps an effect it moves off when the author changed it', async () => {
		const document = makeItem();
		render(ApplyEffectNodeConfig, { props: { document, effects: [node()] } as never });

		await fireEvent.change(screen.getByRole('combobox'), { target: { value: 'blank' } });

		await waitFor(() => expect(document.update).toHaveBeenCalled());
		expect(document.deleteEmbeddedDocuments).not.toHaveBeenCalled();
	});

	it('offers the temp healing of the same card only when there is one', () => {
		const document = makeItem();
		const applyNode = node();
		const temp = {
			id: 'h1',
			type: 'healing',
			healingType: 'tempHealing',
			formula: '2*@key',
			parentNode: null,
			parentContext: null,
		};
		render(ApplyEffectNodeConfig, {
			props: { document, effects: [applyNode, temp] } as never,
		});

		expect(screen.getByRole('option', { name: 'Temp healing 2*@key' })).toBeTruthy();
	});

	it('offers each move of the same card, and stores the move it gives', async () => {
		const document = makeItem();
		const applyNode = node({ recipient: 'self' });
		const move = {
			id: 'm1',
			type: 'move',
			kind: 'free',
			recipient: 'self',
			distance: '6',
			distanceBySize: {},
			ignoreDifficultTerrain: false,
			direction: 'any',
			parentNode: null,
			parentContext: null,
		};
		render(ApplyEffectNodeConfig, {
			props: { document, effects: [applyNode, move] } as never,
		});

		const select = screen.getByRole('combobox', { name: 'Move it gives' });
		await fireEvent.change(select, { target: { value: 'm1' } });

		await waitFor(() =>
			expect(document.update).toHaveBeenCalledWith({
				'system.activation.effects': [expect.objectContaining({ moveNodeId: 'm1' }), move],
			}),
		);
		expect(screen.getByRole('option', { name: 'Move for free, 6 spaces' })).toBeTruthy();
	});

	it('has no move link when the card has no move', () => {
		render(ApplyEffectNodeConfig, { props: { document: makeItem(), effects: [node()] } as never });
		expect(screen.queryByRole('combobox', { name: 'Move it gives' })).toBeNull();
	});
});

describe('ApplyEffectNodeConfig recipients under a save', () => {
	it('offers "each creature that fails" under On Failed Save, and stores it', async () => {
		const document = makeItem();
		const applyNode = node({ parentNode: 'save1', parentContext: 'failedSave' });
		render(ApplyEffectNodeConfig, { props: { document, effects: [applyNode] } as never });

		await fireEvent.click(screen.getByRole('button', { name: 'Each creature that fails' }));

		await waitFor(() =>
			expect(document.update).toHaveBeenCalledWith({
				'system.activation.effects': [expect.objectContaining({ recipient: 'savers' })],
			}),
		);
	});

	it('offers "each creature that saves" under On Successful Save, and neither elsewhere', () => {
		const passed = render(ApplyEffectNodeConfig, {
			props: {
				document: makeItem(),
				effects: [node({ parentNode: 'save1', parentContext: 'passedSave' })],
			} as never,
		});
		expect(screen.getByRole('button', { name: 'Each creature that saves' })).toBeTruthy();
		passed.unmount();

		render(ApplyEffectNodeConfig, { props: { document: makeItem(), effects: [node()] } as never });
		expect(screen.queryByRole('button', { name: /Each creature/ })).toBeNull();
	});
});

describe('ApplyEffectNodeConfig when a self step applies', () => {
	it('stores On a click for a step for the creature that uses this', async () => {
		const document = makeItem();
		render(ApplyEffectNodeConfig, {
			props: { document, effects: [node({ recipient: 'self' })] } as never,
		});

		await fireEvent.click(screen.getByRole('button', { name: 'On a click' }));

		await waitFor(() =>
			expect(document.update).toHaveBeenCalledWith({
				'system.activation.effects': [expect.objectContaining({ waitsForClick: true })],
			}),
		);
	});

	it('stores When used back, and shows no choice for a step for the targets', async () => {
		const document = makeItem();
		const waiting = render(ApplyEffectNodeConfig, {
			props: { document, effects: [node({ recipient: 'self', waitsForClick: true })] } as never,
		});
		await fireEvent.click(screen.getByRole('button', { name: 'When used' }));
		await waitFor(() =>
			expect(document.update).toHaveBeenCalledWith({
				'system.activation.effects': [expect.objectContaining({ waitsForClick: false })],
			}),
		);
		waiting.unmount();

		render(ApplyEffectNodeConfig, { props: { document: makeItem(), effects: [node()] } as never });
		expect(screen.queryByRole('button', { name: 'On a click' })).toBeNull();
	});
});

describe('ApplyEffectNodeConfig for every hero', () => {
	it('stores every hero a player owns as the recipient', async () => {
		const document = makeItem();
		render(ApplyEffectNodeConfig, { props: { document, effects: [node()] } as never });

		await fireEvent.click(
			screen.getByRole('button', { name: 'Every hero a player owns, and the user' }),
		);

		await waitFor(() =>
			expect(document.update).toHaveBeenCalledWith({
				'system.activation.effects': [expect.objectContaining({ recipient: 'heroes' })],
			}),
		);
	});

	it('asks when the step applies, as for the creature that uses this', () => {
		render(ApplyEffectNodeConfig, {
			props: { document: makeItem(), effects: [node({ recipient: 'heroes' })] } as never,
		});

		expect(screen.getByRole('button', { name: 'When used' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'On a click' })).toBeTruthy();
	});
});
