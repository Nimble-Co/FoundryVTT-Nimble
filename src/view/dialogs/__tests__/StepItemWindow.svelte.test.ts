import { fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import StepItemWindow from '../StepItemWindow.svelte';

const spell = (id: string, tier: number, info: string) => ({ id, name: id, img: null, tier, info });

function windowOf(items: object[]) {
	const dialog = { submitActivation: vi.fn(), close: vi.fn(), setPosition: vi.fn() };
	render(StepItemWindow, {
		props: { dialog, title: 'Tessa', icon: 'fa-solid fa-bolt', items } as never,
	});
	return dialog;
}

const names = () => screen.getAllByRole('radio').map((row) => row.querySelector('b')?.textContent);

describe('the window that asks which item a free use uses', () => {
	it('lists items under "Item", with no tier tabs', () => {
		windowOf([
			{ id: 'Dagger', name: 'Dagger', img: null },
			{ id: 'Bow', name: 'Bow', img: null },
		]);

		expect(screen.getByRole('radiogroup', { name: 'Item' })).toBeTruthy();
		expect(screen.queryByRole('tablist')).toBeNull();
		expect(names()).toEqual(['Dagger', 'Bow']);
	});

	it('shows spells one tier at a time, with a tab and a count for each tier', () => {
		windowOf([
			spell('Zap', 0, 'Lightning'),
			spell('Ice Lance', 0, 'Ice'),
			spell('Ignite', 1, 'Fire'),
		]);

		const tabs = screen.getAllByRole('tab');
		expect(tabs.map((tab) => tab.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
			'Cantrip 2',
			'Tier 1 1',
		]);
		expect(tabs[0].getAttribute('aria-selected')).toBe('true');
		expect(screen.getByRole('radiogroup', { name: 'Spell' })).toBeTruthy();
		expect(names()).toEqual(['Zap', 'Ice Lance']);
		expect(screen.getAllByRole('radio')[1].textContent).toContain('Ice');
	});

	it('casts the spell that the player picks on another tab, and ticks the tab that holds it', async () => {
		const dialog = windowOf([spell('Zap', 0, 'Lightning'), spell('Ignite', 1, 'Fire')]);

		await fireEvent.click(screen.getByRole('tab', { name: /Tier 1/ }));
		expect(names()).toEqual(['Ignite']);
		const tickOn = () =>
			screen.getAllByRole('tab').map((tab) => !!tab.querySelector('.tier__tick'));
		expect(tickOn()).toEqual([true, false]);
		await fireEvent.click(screen.getByRole('radio', { name: /Ignite/ }));
		expect(tickOn()).toEqual([false, true]);
		await fireEvent.click(screen.getByRole('button', { name: /Use/ }));

		expect(dialog.submitActivation).toHaveBeenCalledWith('Ignite');
	});

	it('moves the window back onto the screen after a tab changes the list', async () => {
		const dialog = windowOf([spell('Zap', 0, 'Lightning'), spell('Ignite', 1, 'Fire')]);

		await fireEvent.click(screen.getByRole('tab', { name: /Tier 1/ }));
		await tick();

		expect(dialog.setPosition).toHaveBeenCalledOnce();
	});
});
