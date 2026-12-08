import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import ActorTransformCreaturePicks from '../ActorTransformCreaturePicks.svelte';
import { createCreaturePicksState } from '../creaturePicksState.svelte.js';

const owl = { uuid: 'Actor.Owl', name: 'Owl', img: null, info: 'Level 1/4, Tiny, HP 8, Fly 10' };
const rat = { uuid: 'Actor.Rat', name: 'Rat', img: null, info: 'Level 1/4, Tiny, HP 4, Climb 4' };

describe('the creature list of a use window', () => {
	it('is under "Transform into", and only the picked creature has a tick', () => {
		const picks = createCreaturePicksState([{ nodeId: 'apply', options: [owl, rat] }]);

		render(ActorTransformCreaturePicks, { props: { picks } });

		const group = screen.getByRole('radiogroup', { name: 'Transform into' });
		expect(group.textContent).toContain('Transform into');
		const [first, second] = screen.getAllByRole('radio');
		expect(first.getAttribute('aria-checked')).toBe('true');
		expect(first.querySelector('.pick__tick')).not.toBeNull();
		expect(second.querySelector('.pick__tick')).toBeNull();
		expect(second.textContent).toContain('HP 4, Climb 4');
	});
});
