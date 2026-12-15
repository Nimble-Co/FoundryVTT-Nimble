import { render, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SpellIndexEntry } from '#utils/spell/getSpells.js';
import LevelUpSpellCardStateHarness from '../../../../../../tests/harnesses/LevelUpSpellCardStateHarness.svelte';

/** Back `fromUuid` with one in-memory spell document. */
function stubSpellDocument(uuid: string, system: Record<string, unknown>): void {
	vi.stubGlobal('fromUuid', async (requested: string) =>
		requested === uuid ? { uuid, system } : null,
	);
}

function createIndexEntry(tier: number): SpellIndexEntry {
	return {
		uuid: 'Item.test-spell',
		name: 'Test Spell',
		img: 'icons/svg/explosion.svg',
		school: 'fire',
		tier,
		isUtility: false,
		classes: [],
	};
}

describe('createLevelUpSpellCardState', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('labels a tiered spell with its tier in mana', async () => {
		stubSpellDocument('Item.test-spell', { tier: 3 });
		const { getByTestId } = render(LevelUpSpellCardStateHarness, {
			props: { spell: createIndexEntry(3) },
		});

		await waitFor(() => expect(getByTestId('loaded').textContent).toBe('true'));
		expect(getByTestId('cost-label').textContent).toBe('3 Mana');
	});

	it('labels the cost at the tier a pinning class would actually cast at', async () => {
		stubSpellDocument('Item.test-spell', { tier: 1, scaling: { mode: 'upcast' } });
		const actor = {
			items: {
				contents: [{ type: 'class', system: { spellcasting: { castAtHighestTier: true } } }],
			},
			system: { resources: { highestUnlockedSpellTier: 3 } },
		};
		const { getByTestId } = render(LevelUpSpellCardStateHarness, {
			props: { spell: createIndexEntry(1), actor },
		});

		await waitFor(() => expect(getByTestId('loaded').textContent).toBe('true'));
		expect(getByTestId('cost-label').textContent).toBe('3 Mana');
	});

	it('labels a spell that does not scale with its own tier under a pinning class', async () => {
		stubSpellDocument('Item.test-spell', { tier: 1, scaling: { mode: 'none' } });
		const actor = {
			items: {
				contents: [{ type: 'class', system: { spellcasting: { castAtHighestTier: true } } }],
			},
			system: { resources: { highestUnlockedSpellTier: 5 } },
		};
		const { getByTestId } = render(LevelUpSpellCardStateHarness, {
			props: { spell: createIndexEntry(1), actor },
		});

		await waitFor(() => expect(getByTestId('loaded').textContent).toBe('true'));
		expect(getByTestId('cost-label').textContent).toBe('1 Mana');
	});

	it("labels a spell that a new feature grants with the cost of that feature's only-cost option", async () => {
		stubSpellDocument('Item.test-spell', { tier: 9 });
		const actor = {
			items: {
				contents: [
					{
						type: 'class',
						system: { spellcasting: { cost: { poolIdentifier: 'pilfered-power', amount: '1' } } },
					},
				],
			},
			getRollData: () => ({}),
		};
		const onlyCostOptions = [
			{ appliesToSpell: () => false, costTextFor: () => '10 temp HP' },
			{ appliesToSpell: () => true, costTextFor: () => '1d4 Wounds' },
		];
		const { getByTestId } = render(LevelUpSpellCardStateHarness, {
			props: { spell: createIndexEntry(9), actor, onlyCostOptions },
		});

		await waitFor(() => expect(getByTestId('loaded').textContent).toBe('true'));
		expect(getByTestId('cost-label').textContent).toBe('1d4 Wounds');
	});

	it('shows no cost for a cantrip', async () => {
		stubSpellDocument('Item.test-spell', { tier: 0 });
		const { getByTestId } = render(LevelUpSpellCardStateHarness, {
			props: { spell: createIndexEntry(0) },
		});

		await waitFor(() => expect(getByTestId('loaded').textContent).toBe('true'));
		expect(getByTestId('cost-label').textContent).toBe('');
	});
});
