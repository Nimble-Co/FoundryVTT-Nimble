import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

import IdentifierField from '../IdentifierField.svelte';

function fakeItem(name: string, storedIdentifier: string) {
	const item = {
		name,
		_source: { system: { identifier: storedIdentifier } },
		update: vi.fn(),
		get reactive() {
			return item;
		},
	};
	return item;
}

function renderField(name: string, storedIdentifier = '') {
	const item = fakeItem(name, storedIdentifier);
	render(IdentifierField, { props: { item: item as never } });
	return { item, field: screen.getByRole('textbox', { name: 'Identifier' }) };
}

describe('IdentifierField', () => {
	it('shows the name-based Identifier as a placeholder when the field is blank', () => {
		const { field } = renderField('Tonic +');

		expect(field).toHaveValue('');
		expect(field).toHaveAttribute('placeholder', 'tonic-plus');
		expect(field).not.toHaveAttribute('readonly');
		expect(field).toHaveAccessibleDescription(
			'Leave blank to use the name. If you change it, update the items that link to it.',
		);
	});

	it('shows a typed Identifier', () => {
		const { field } = renderField('Tonic +', 'tonic-special');

		expect(field).toHaveValue('tonic-special');
	});

	it('saves the typed text in Identifier form', async () => {
		const { item, field } = renderField('Tonic +');

		await fireEvent.change(field, { target: { value: 'Tonic Plus' } });

		expect(item.update).toHaveBeenCalledWith({ 'system.identifier': 'tonic-plus' });
		expect(field).toHaveValue('tonic-plus');
	});

	it('saves a blank field so the Identifier follows the name again', async () => {
		const { item, field } = renderField('Tonic +', 'tonic-special');

		await fireEvent.change(field, { target: { value: '   ' } });

		expect(item.update).toHaveBeenCalledWith({ 'system.identifier': '' });
	});
});
