import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';

import IdentifierField from '../IdentifierField.svelte';

describe('IdentifierField', () => {
	it('shows the Identifier, does not let you change it, and gives the field a name and help text', () => {
		render(IdentifierField, { props: { identifier: 'oak-warden' } });

		const field = screen.getByRole('textbox', { name: 'Identifier' });
		expect(field).toHaveValue('oak-warden');
		expect(field).toHaveAttribute('readonly');
		expect(field).toHaveAccessibleDescription(
			'Comes from the name. If you rename this item, update the items that link to it.',
		);
	});
});
