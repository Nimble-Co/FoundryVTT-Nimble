import { render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

import ItemHeader from '../ItemHeader.svelte';

function fakeItem(name: string) {
	const item = {
		name,
		update: vi.fn(),
		get reactive() {
			return item;
		},
	};
	return item;
}

describe('ItemHeader', () => {
	it('lets the name be edited', () => {
		render(ItemHeader, { props: { item: fakeItem('Ring of Flight') as never } });

		const field = screen.getByRole('textbox');
		expect(field).toHaveValue('Ring of Flight');
		expect(field).not.toHaveAttribute('readonly');
	});

	it('shows a read-only shown name in place of the real one', () => {
		render(ItemHeader, {
			props: { item: fakeItem('Ring of Flight') as never, shownName: 'Plain Ring', readonly: true },
		});

		const field = screen.getByRole('textbox');
		expect(field).toHaveValue('Plain Ring');
		expect(field).toHaveAttribute('readonly');
	});
});
