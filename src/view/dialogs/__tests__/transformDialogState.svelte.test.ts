import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { standInCreature, standInOwl } from '../../../../tests/fixtures/transformation.js';
import { startTransformation } from '../../../utils/transformation/startTransformation.js';
import { createTransformDialogState } from '../transformDialogState.svelte.js';

type Props = ReturnType<Parameters<typeof createTransformDialogState>[0]>;

function hero(name = 'Tessa') {
	return Object.assign(standInCreature({ name }), {
		levels: { character: 5 },
		system: { attributes: { sizeCategory: 'medium' } },
	});
}

function owl(options: Parameters<typeof standInOwl>[0] = {}) {
	return Object.assign(standInOwl({ size: 'tiny', ...options }), {
		system: { attributes: { sizeCategory: 'tiny' }, details: { level: '1/4' } },
	});
}

function stateOf(actor: object = hero(), creature?: object) {
	const dialog = { submitActivation: vi.fn(), close: vi.fn(), setPosition: vi.fn() };
	const state = createTransformDialogState(() => ({ actor, creature, dialog }) as Props);
	return { state, dialog };
}

/** A drop of a document, as a browser gives it. */
function dropOf(type: string, uuid = 'Actor.Owl') {
	return {
		preventDefault: vi.fn(),
		stopPropagation: vi.fn(),
		dataTransfer: { getData: () => JSON.stringify({ type, uuid }) },
	} as unknown as DragEvent;
}

const warn = vi.fn();

beforeEach(() => {
	warn.mockReset();
	vi.stubGlobal('ui', { notifications: { warn } });
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('the place of the Transform window', () => {
	it('moves the window back onto the screen after Advanced opens or closes', async () => {
		const { state, dialog } = stateOf(hero(), owl());

		state.toggleAdvanced();
		await tick();
		expect(dialog.setPosition).toHaveBeenCalledOnce();

		state.toggleAdvanced();
		await tick();
		expect(dialog.setPosition).toHaveBeenCalledTimes(2);
	});

	it('moves the window back onto the screen after a creature is dropped in it', async () => {
		vi.stubGlobal('fromUuid', async () => owl());
		const { state, dialog } = stateOf();

		await state.drop(dropOf('Actor'));
		await tick();

		expect(dialog.setPosition).toHaveBeenCalledOnce();
	});
});

describe('the Transform window', () => {
	it('opens empty, and cannot transform without a creature', () => {
		const { state, dialog } = stateOf();

		expect(state.title).toBe('Transform Tessa');
		expect(state.actor).toEqual({
			name: 'Tessa',
			img: 'portraits/tessa.webp',
			info: 'Level 5, Medium',
		});
		expect(state.creature).toBeNull();
		expect(state.disabledReason).toBe('First drag a creature into the box');

		state.transform();

		expect(dialog.submitActivation).not.toHaveBeenCalled();
	});

	it('opens with the creature that was dropped on the sheet', () => {
		const { state } = stateOf(hero(), owl());

		expect(state.creature).toEqual({
			name: 'Owl',
			img: 'portraits/owl.webp',
			info: 'Level 1/4, Tiny',
		});
		expect(state.disabledReason).toBe('');
	});

	it('takes a creature in its box, and takes it out again', async () => {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => owl()),
		);
		const { state } = stateOf();

		await state.drop(dropOf('Actor'));
		expect(state.creature?.name).toBe('Owl');

		state.clear();
		expect(state.creature).toBeNull();
	});

	it('takes no other document and no Party Inventory', async () => {
		const { state } = stateOf();

		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => owl()),
		);
		await state.drop(dropOf('Item'));
		expect(state.creature).toBeNull();
		expect(fromUuid).not.toHaveBeenCalled();

		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => owl({ type: 'partyInventory' })),
		);
		await state.drop(dropOf('Actor'));
		expect(state.creature).toBeNull();
		expect(warn).toHaveBeenCalledExactlyOnceWith('The Party Inventory is not a creature.');
	});

	it('keeps the creature it has when the dropped one cannot be found, and gives the reason', async () => {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => null),
		);
		const { state } = stateOf(hero(), owl());

		await state.drop(dropOf('Actor'));

		expect(state.creature?.name).toBe('Owl');
		expect(warn).toHaveBeenCalledExactlyOnceWith('The creature cannot be found.');
	});

	it('gives the creature and the default look', () => {
		const creature = owl();
		const { state, dialog } = stateOf(hero(), creature);

		state.transform();

		expect(dialog.submitActivation).toHaveBeenCalledExactlyOnceWith({
			creature,
			look: { name: 'own', art: 'form', vision: 'own', light: 'own' },
		});
	});

	it('gives the look that the player chose', () => {
		const { state, dialog } = stateOf(hero(), owl());

		for (const { part } of state.look) state.choose(part, part === 'art' ? 'own' : 'form');
		state.choose('name', 'both');
		state.transform();

		expect(dialog.submitActivation.mock.calls[0][0].look).toEqual({
			name: 'both',
			art: 'own',
			vision: 'form',
			light: 'form',
		});
	});

	it('names each choice with the names of the two creatures', () => {
		const { state } = stateOf(hero(), owl());

		const whose = [
			{ value: 'own', label: "Tessa's" },
			{ value: 'form', label: "Owl's" },
		];
		expect(state.look).toEqual([
			{
				part: 'name',
				label: 'Name',
				value: 'own',
				options: [
					{ value: 'own', label: 'Tessa' },
					{ value: 'form', label: 'Owl' },
					{ value: 'both', label: 'Tessa (Owl)' },
				],
			},
			{ part: 'art', label: 'Art and portrait', value: 'form', options: whose },
			{ part: 'vision', label: 'Vision', value: 'own', options: whose },
			{ part: 'light', label: 'Light', value: 'own', options: whose },
		]);
	});

	it('names the choices of the form before there is a creature', () => {
		const { state } = stateOf();

		expect(state.look[0].options.map(({ label }) => label)).toEqual([
			'Tessa',
			'Creature',
			'Tessa (Creature)',
		]);
	});

	it('changes nothing when it is cancelled', () => {
		const actor = hero();
		const { state, dialog } = stateOf(actor, owl());

		state.choose('name', 'form');
		state.cancel();

		expect(dialog.close).toHaveBeenCalledOnce();
		expect(dialog.submitActivation).not.toHaveBeenCalled();
		expect(actor.effects).toEqual([]);
	});

	it('shows the normal form of a creature that is itself transformed', async () => {
		const creature = owl();
		await startTransformation(creature, { creature: hero('Worg'), look: { name: 'form' } });
		creature.system.attributes.sizeCategory = creature.size();

		const { state } = stateOf(hero(), creature);

		expect(state.creature).toEqual({
			name: 'Owl',
			img: 'portraits/owl.webp',
			info: 'Level 1/4, Tiny',
		});
	});
});
