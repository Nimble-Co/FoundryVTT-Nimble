import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import {
	blankHero,
	featureHero,
	heroContext,
} from '../../../../../../tests/fixtures/actorSheets/heroFixtures.ts';
import { createSheetUiState } from '../../../shared/sheetUiState.ts';
import { heroFeaturesTab } from '../../heroFeaturesTab.ts';
import type { HeroActorLike } from '../../heroSource.ts';
import HeroFeaturesTab from '../HeroFeaturesTab.svelte';

const FEAT = 'NIMBLE.actorSheet.hero.features';

function renderTab(actor: HeroActorLike = featureHero(), editing = false, context = heroContext()) {
	const ui = $state({ ...createSheetUiState('features'), editing });
	const perform = vi.fn();
	render(HeroFeaturesTab, { view: heroFeaturesTab(actor, context), ui, perform });
	return { ui, perform };
}

describe('HeroFeaturesTab', () => {
	it('shows the class with its subheadings, then the ancestry, the background and the boons', () => {
		renderTab();

		expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
			'NIMBLE.featureTypes.class',
			'Path of the Red Mist',
			'Savage Arsenal',
			'NIMBLE.featureTypeHeadings.ancestry',
			'NIMBLE.featureTypeHeadings.background',
			'NIMBLE.featureTypeHeadings.boon',
		]);
	});

	it('posts a passive feature to chat from its row', async () => {
		const { perform } = renderTab();

		await fireEvent.click(
			screen.getByRole('button', { name: new RegExp(`${FEAT}.post.*Quick Tempered`) }),
		);

		expect(perform).toHaveBeenCalledWith({ kind: 'activate', itemId: 'quickTempered' });
	});

	it('shows the enriched description of an open row, with its inline roll', async () => {
		const enriched = '<p>Roll <a class="inline-roll" data-formula="1d6">1d6</a> once.</p>';
		const { ui } = renderTab(
			featureHero(),
			false,
			heroContext({ enrichedDescriptions: { quickTempered: enriched } }),
		);

		ui.openRows = ['quickTempered'];

		await waitFor(() => expect(document.querySelector('a.inline-roll')).toHaveTextContent('1d6'));
	});

	it('shows Create Feature only in edit mode', async () => {
		renderTab(blankHero());
		expect(screen.queryByRole('button', { name: `${FEAT}.create` })).toBeNull();
	});

	it('creates a feature in edit mode', async () => {
		const { perform } = renderTab(blankHero(), true);

		await fireEvent.click(screen.getByRole('button', { name: `${FEAT}.create` }));

		expect(perform).toHaveBeenCalledWith({ kind: 'createItem', itemType: 'feature' });
	});

	it('opens the rows under the subheadings too with Expand all', async () => {
		const { ui } = renderTab();

		await fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));

		expect(ui.openRows).toContain('bloodlust');
		expect(ui.openRows).toContain('mightyEndurance');
		expect(ui.openRows).toContain('boonLuck');
	});

	describe('while transformed', () => {
		const UNUSABLE = 'NIMBLE.transformation.unusable.reason';
		const transformed = (formId = 'owlForm') => {
			const hero = featureHero({ form: { id: formId, name: 'Owl', canEnd: true } });
			hero.items = hero.items.map((item) =>
				['rage', 'quickTempered'].includes(item.id) ? { ...item, unusable: true } : item,
			);
			return hero;
		};
		const toggle = () => screen.getByRole('button', { name: new RegExp(UNUSABLE) });

		it('shows the Unusable group closed at the bottom, with its number', () => {
			renderTab(transformed());

			expect(toggle()).toHaveAttribute('aria-expanded', 'false');
			expect(toggle()).toHaveTextContent('NIMBLE.actorSheet.shared.unusable.many.features');
			expect(screen.getAllByRole('heading').at(-1)).toHaveTextContent(UNUSABLE);
			expect(screen.queryByText('Quick Tempered')).toBeNull();
		});

		it('opens on a click; you can read the rows and open their window, but not use them', async () => {
			const { ui, perform } = renderTab(transformed());

			await fireEvent.click(toggle());

			expect(toggle()).toHaveAttribute('aria-expanded', 'true');
			expect(ui.openGroups).toEqual(['unusable-features-owlForm']);
			expect(screen.getByText('Quick Tempered')).toBeInTheDocument();
			expect(
				screen.queryByRole('button', {
					name: /(post|row\.use) \{"name":"(Rage|Quick Tempered)"\}/,
				}),
			).toBeNull();
			await fireEvent.click(
				screen.getByRole('button', { name: 'Reveal description for Quick Tempered' }),
			);
			expect(ui.openRows).toEqual(['quickTempered']);
			await fireEvent.click(screen.getByRole('button', { name: 'Configure Quick Tempered' }));
			expect(perform).toHaveBeenCalledWith({ kind: 'openItem', itemId: 'quickTempered' });
		});

		it('starts closed again in the next Form', () => {
			const ui = $state(createSheetUiState('features'));
			ui.openGroups = ['unusable-features-owlForm'];
			render(HeroFeaturesTab, {
				view: heroFeaturesTab(transformed('batForm'), heroContext()),
				ui,
				perform: vi.fn(),
			});

			expect(toggle()).toHaveAttribute('aria-expanded', 'false');
		});

		it('opens the rows of the Unusable group too with Expand all', async () => {
			const { ui } = renderTab(transformed());

			await fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));

			expect(ui.openRows).toContain('quickTempered');
			expect(ui.openRows).toContain('rage');
		});

		it('has no Unusable group after the Form', () => {
			renderTab(featureHero());

			expect(screen.queryByRole('button', { name: new RegExp(UNUSABLE) })).toBeNull();
		});
	});
});
