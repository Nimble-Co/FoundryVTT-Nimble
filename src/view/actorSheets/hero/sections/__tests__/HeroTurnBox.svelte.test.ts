import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	blankHero,
	heroContext,
	heroTurn,
} from '../../../../../../tests/fixtures/actorSheets/heroFixtures.ts';
import { createSheetUiState } from '../../../shared/sheetUiState.ts';
import { heroRail } from '../../heroRail.ts';
import HeroTurnBox from '../HeroTurnBox.svelte';

const turnWith = (current: number) => {
	const combat = heroTurn({ actions: { current, effectiveMax: 3 } });
	const turn = heroRail(blankHero(), heroContext({ combat })).turn;
	if (!turn) throw new Error('no turn');
	return turn;
};

const cell = (number: number) =>
	screen.getByRole('button', { name: new RegExp(`Action {"number":"${number}"}`) });

describe('HeroTurnBox', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('continues the turn without spending an action or ending the turn', async () => {
		const ui = $state(createSheetUiState('core'));
		const perform = vi.fn();
		render(HeroTurnBox, { turn: turnWith(1), ui, perform, compact: true });

		const endTurn = () => screen.getByRole('button', { name: 'NIMBLE.ui.heroicActions.endTurn' });
		await fireEvent.click(endTurn());
		const dialog = screen.getByRole('alertdialog', {
			name: 'NIMBLE.actorSheet.hero.rail.endTurnQuestion',
		});
		await fireEvent.click(
			screen.getByRole('button', { name: 'NIMBLE.actorSheet.hero.turn.keepPlaying' }),
		);

		expect(dialog).not.toBeInTheDocument();
		expect(endTurn()).toBeEnabled();
		expect(perform).not.toHaveBeenCalled();
	});

	it('ends immediately when there are no actions left', async () => {
		const ui = $state(createSheetUiState('core'));
		const perform = vi.fn();
		render(HeroTurnBox, { turn: turnWith(0), ui, perform });

		await fireEvent.click(screen.getByRole('button', { name: 'NIMBLE.ui.heroicActions.endTurn' }));

		expect(screen.queryByRole('alertdialog')).toBeNull();
		expect(perform).toHaveBeenCalledWith({ kind: 'endTurn' });
	});

	it('pulses the cells just spent when the actions left go down', async () => {
		const ui = $state(createSheetUiState('core'));
		const { rerender } = render(HeroTurnBox, { turn: turnWith(3), ui, perform: vi.fn() });
		expect(cell(1)).not.toHaveAttribute('data-just-spent');

		await rerender({ turn: turnWith(1) });

		expect(cell(1)).not.toHaveAttribute('data-just-spent');
		expect(cell(2)).toHaveAttribute('data-just-spent');
		expect(cell(3)).toHaveAttribute('data-just-spent');
	});

	it('does not pulse when an action comes back', async () => {
		const ui = $state(createSheetUiState('core'));
		const { rerender } = render(HeroTurnBox, { turn: turnWith(1), ui, perform: vi.fn() });

		await rerender({ turn: turnWith(2) });

		expect(cell(2)).not.toHaveAttribute('data-just-spent');
	});

	it('clears the pulse after 0.6 s also when no animation runs', async () => {
		vi.useFakeTimers();
		const ui = $state(createSheetUiState('core'));
		const { rerender } = render(HeroTurnBox, { turn: turnWith(3), ui, perform: vi.fn() });
		await rerender({ turn: turnWith(2) });
		expect(cell(3)).toHaveAttribute('data-just-spent');

		await vi.advanceTimersByTimeAsync(600);

		expect(cell(3)).not.toHaveAttribute('data-just-spent');
	});
});
