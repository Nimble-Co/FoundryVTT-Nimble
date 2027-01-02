import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import EffectChoiceField from '../EffectChoiceField.svelte';

const choices = [
	{ id: 'hurt', label: 'Attack: 1d6 radiant' },
	{ id: 'heal', label: 'Heal: 1d6' },
];

describe('the pick between the effects of a use', () => {
	it('is under "Which action?" with nothing picked', () => {
		render(EffectChoiceField, { props: { choices, picked: null } });

		const group = screen.getByRole('radiogroup', { name: 'Which action?' });
		expect(group.textContent).toContain('Which action?');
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

	it('shows a single heal for a base cast', () => {
		const heal = { ...choices[1], uses: { unit: 'heal' as const, remaining: 1, max: 1 } };
		render(EffectChoiceField, { props: { choices: [choices[0], heal], picked: null } });
		expect(
			screen.getByRole('radio', { name: 'Heal: 1d6', description: '1 heal left' }),
		).toBeTruthy();
	});

	it('shows the allowance below Heal before choosing and while attacking', async () => {
		const heal = { ...choices[1], uses: { unit: 'heal' as const, remaining: 2, max: 3 } };
		render(EffectChoiceField, { props: { choices: [choices[0], heal], picked: null } });
		const radio = screen.getByRole('radio', {
			name: 'Heal: 1d6',
			description: '2 out of 3 heals left',
		});
		expect(screen.getByText('2 out of 3 heals left')).toBeTruthy();
		await fireEvent.click(radio);
		await fireEvent.click(screen.getByRole('radio', { name: 'Attack: 1d6 radiant' }));
		expect(screen.getByText('2 out of 3 heals left')).toBeTruthy();
	});

	it('shows nothing for a use that offers no choice', () => {
		render(EffectChoiceField, { props: { choices: [], picked: null } });

		expect(screen.queryByRole('radiogroup')).toBeNull();
	});
});
