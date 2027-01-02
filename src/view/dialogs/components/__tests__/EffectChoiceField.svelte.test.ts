import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import EffectChoiceField from '../EffectChoiceField.svelte';

const choices = [
	{ id: 'hurt', label: 'Attack: 1d6 radiant' },
	{ id: 'heal', label: 'Heal: 1d6' },
];

describe('the pick between the effects of a use', () => {
	it('is under "What does it do?" with nothing picked', () => {
		render(EffectChoiceField, { props: { choices, picked: null } });

		const group = screen.getByRole('radiogroup', { name: 'What does it do?' });
		expect(group.textContent).toContain('What does it do?');
		const radios = screen.getAllByRole('radio') as HTMLInputElement[];
		expect(radios.map((radio) => radio.checked)).toEqual([false, false]);
	});

	it('gives the id of the effect the player picks', async () => {
		render(EffectChoiceField, { props: { choices, picked: null } });

		await fireEvent.click(screen.getByRole('radio', { name: 'Heal: 1d6' }));

		const radios = screen.getAllByRole('radio') as HTMLInputElement[];
		expect(radios.map((radio) => radio.checked)).toEqual([false, true]);
		expect(radios[1]?.value).toBe('heal');
	});

	it('shows nothing for a use that offers no choice', () => {
		render(EffectChoiceField, { props: { choices: [], picked: null } });

		expect(screen.queryByRole('radiogroup')).toBeNull();
	});
});
