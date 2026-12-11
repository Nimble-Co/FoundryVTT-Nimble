import { fireEvent, render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ObjectDescriptionTab from '../ObjectDescriptionTab.svelte';

// The ProseMirror editor needs Foundry's custom element, which happy-dom lacks.
vi.mock('../../components/Editor.svelte', () => ({ default: () => {} }));

const { game } = globalThis as unknown as {
	game: { user: { isGM?: boolean }; i18n: { localize(key: string): string } };
};
const { user } = game;

function makeItem(identified: boolean) {
	const system = $state({
		identified,
		description: { public: 'A sword of fire.', unidentified: 'A warm sword.', secret: 'Cursed.' },
	});
	const item = {
		uuid: 'Item.sword',
		isEmbedded: false,
		getRollData: () => ({}),
		reactive: { system },
	};
	return { item, system };
}

function show(item: unknown) {
	render(ObjectDescriptionTab, { context: new Map([['document', item]]) });
}

function tabNames() {
	return screen.getAllByRole('button').map((button) => button.textContent?.trim());
}

describe('ObjectDescriptionTab', () => {
	let localizeSpy: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		// These tabs have no tooltip, and the shared localize mock throws on an undefined key.
		const localize = game.i18n.localize;
		localizeSpy = vi
			.spyOn(game.i18n, 'localize')
			.mockImplementation((key: string) => (key ? localize(key) : ''));
	});

	afterEach(() => {
		delete user.isGM;
		localizeSpy.mockRestore();
	});

	it('shows the GM every tab, identified or not', () => {
		user.isGM = true;
		show(makeItem(false).item);

		expect(tabNames()).toEqual(['Base', 'Unidentified', 'Secret']);
	});

	it('shows a player only the Base tab of an identified object', () => {
		user.isGM = false;
		show(makeItem(true).item);

		expect(tabNames()).toEqual(['Base']);
		expect(screen.getByRole('heading', { name: 'Description' })).toBeTruthy();
	});

	it('shows a player only the Unidentified tab of an unidentified object', () => {
		user.isGM = false;
		show(makeItem(false).item);

		expect(tabNames()).toEqual(['Unidentified']);
		expect(screen.getByRole('heading', { name: 'Unidentified Description' })).toBeTruthy();
		expect(screen.queryByRole('heading', { name: 'Description' })).toBeNull();
	});

	it('moves an open player sheet to the Base tab when the GM identifies the object', () => {
		user.isGM = false;
		const { item, system } = makeItem(false);
		show(item);

		system.identified = true;
		flushSync();

		expect(tabNames()).toEqual(['Base']);
		expect(screen.getByRole('heading', { name: 'Description' })).toBeTruthy();
	});

	it('keeps the GM on the tab they picked when the object changes', () => {
		user.isGM = true;
		const { item, system } = makeItem(true);
		show(item);

		fireEvent.click(screen.getByRole('button', { name: 'Secret' }));
		flushSync();
		system.identified = false;
		flushSync();

		expect(screen.getByRole('heading', { name: 'Secret Notes' })).toBeTruthy();
	});

	it('moves an open player sheet to the Unidentified tab when the GM unidentifies the object', () => {
		user.isGM = false;
		const { item, system } = makeItem(true);
		show(item);

		system.identified = false;
		flushSync();

		expect(tabNames()).toEqual(['Unidentified']);
		expect(screen.getByRole('heading', { name: 'Unidentified Description' })).toBeTruthy();
		expect(screen.queryByRole('heading', { name: 'Description' })).toBeNull();
	});
});
