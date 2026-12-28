import { fireEvent, render, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it, onTestFinished } from 'vitest';

import type { NimbleFeatureItem } from '#documents/item/feature.js';
import type { ClassFeatureIndex } from '#utils/classProgression/getClassFeatures.ts';
// @ts-expect-error - Svelte component default export is provided by the Svelte compiler
import LevelUpClassFeatureSelection from '../LevelUpClassFeatureSelection.svelte';

const POOL = [
	{ uuid: 'Item.order-a', name: 'Order A' },
	{ uuid: 'Item.order-b', name: 'Order B' },
	{ uuid: 'Item.order-c', name: 'Order C' },
];

/** Two features at one level whose options draw from the same pool. */
function optionFeature(uuid: string, name: string): NimbleFeatureItem {
	return {
		uuid,
		name,
		system: {
			class: 'commander',
			levelUpOptions: [
				{
					id: 'pick',
					label: `Pick from ${name}`,
					applyAtLevels: [6],
					selectionGroups: ['orders'],
					selectionCount: 1,
					rules: [],
				},
			],
		},
	} as unknown as NimbleFeatureItem;
}

function setup(owned: string[] = ['Item.order-c']) {
	const g = globalThis as unknown as { fromUuid?: (uuid: string) => Promise<unknown> };
	const original = g.fromUuid;
	const docs = new Map(POOL.map((entry) => [entry.uuid, { ...entry, system: {} }]));
	g.fromUuid = async (uuid: string) => docs.get(uuid) ?? null;
	onTestFinished(() => {
		g.fromUuid = original;
	});
	const index: ClassFeatureIndex = new Map([
		[
			'commander',
			new Map([
				[
					1,
					POOL.map((entry) => ({ uuid: entry.uuid, group: 'orders', selectionCountByLevel: {} })),
				],
			]),
		],
	]);

	return render(LevelUpClassFeatureSelection, {
		props: {
			classFeatures: {
				autoGrant: [],
				selectionGroups: new Map(),
				optionFeatures: [
					optionFeature('Item.first', 'First Feature'),
					optionFeature('Item.second', 'Second Feature'),
				],
			},
			classIdentifier: 'commander',
			levelingTo: 6,
			selectedFeatures: new Map(),
			selectedOptionIds: new Map(),
			selectedOptionSubItems: new Map(),
			ownedItemUuids: new Set(owned),
			classFeatureIndex: index,
		},
	});
}

const picker = (container: HTMLElement, name: string) =>
	within(
		[...container.querySelectorAll<HTMLElement>('.feature-option-picker')].find((el) =>
			el.textContent?.includes(name),
		) as HTMLElement,
	);

const offered = (container: HTMLElement, name: string) =>
	picker(container, name)
		.queryAllByRole('button', { name: /^Select / })
		.map((button) => button.getAttribute('aria-label'));

describe('LevelUpClassFeatureSelection, two pickers that share a pool', () => {
	it('does not offer in one picker what the other picker has picked, until it is unpicked', async () => {
		const { container } = setup();

		await waitFor(() => expect(offered(container, 'Second Feature')).toHaveLength(2));
		expect(offered(container, 'First Feature')).toEqual(['Select Order A', 'Select Order B']);

		await fireEvent.click(
			picker(container, 'First Feature').getByRole('button', { name: 'Select Order A' }),
		);

		await waitFor(() => expect(offered(container, 'Second Feature')).toEqual(['Select Order B']));

		await fireEvent.click(
			picker(container, 'First Feature').getByRole('button', { name: /Order A/ }),
		);

		await waitFor(() =>
			expect(offered(container, 'Second Feature')).toEqual(['Select Order A', 'Select Order B']),
		);
	});

	it('auto-selects the last option left in one picker only', async () => {
		const { container } = setup(['Item.order-b', 'Item.order-c']);
		const listing = () =>
			[...container.querySelectorAll('.feature-option-picker')].filter((el) =>
				el.textContent?.includes('Order A'),
			);

		await waitFor(() => expect(listing().length).toBeGreaterThan(0));
		await new Promise((resolve) => setTimeout(resolve, 100));
		expect(listing()).toHaveLength(1);
	});
});
