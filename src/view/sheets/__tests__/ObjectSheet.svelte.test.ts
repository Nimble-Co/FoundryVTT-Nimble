import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setUserIsGm, unidentifiedRing } from '../../../../tests/fixtures/unidentifiedObject.ts';
import ObjectSheet from '../ObjectSheet.svelte';

// The ProseMirror editor needs Foundry's custom element, which happy-dom lacks.
vi.mock('../components/Editor.svelte', () => ({ default: () => {} }));

async function openConfig(identified: boolean) {
	const ring = unidentifiedRing();
	const system = {
		...ring.system,
		identified,
		identifier: '',
		objectType: 'misc',
		objectSizeType: 'slots',
		container: { enabled: false },
		properties: { selected: [], strengthRequirement: { value: null } },
	};
	const item = {
		...ring,
		system,
		_source: { system },
		get reactive() {
			return item;
		},
	};
	render(ObjectSheet, { props: { item, sheet: {} } as never });
	await fireEvent.click(screen.getByRole('tab', { name: 'Config' }));
}

describe('ObjectSheet config tab', () => {
	beforeEach(() => {
		// The description tabs have no tooltip, and the shared localize mock throws on an undefined key.
		const localize = game.i18n.localize.bind(game.i18n);
		vi.spyOn(game.i18n, 'localize').mockImplementation((key) => (key ? localize(key) : ''));
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('hides the identifier, which spells the real name, while a player cannot see that name', async () => {
		setUserIsGm(false);
		await openConfig(false);

		expect(screen.queryByPlaceholderText('ring-of-flight')).toBeNull();
		expect(screen.getByText('General Configuration')).toBeTruthy();
	});

	it('shows a player the identifier of an identified object', async () => {
		setUserIsGm(false);
		await openConfig(true);

		expect(screen.getByPlaceholderText('ring-of-flight')).toBeTruthy();
	});
});
