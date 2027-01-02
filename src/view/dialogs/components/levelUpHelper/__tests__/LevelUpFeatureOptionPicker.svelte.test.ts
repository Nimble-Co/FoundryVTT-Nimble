import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import type { NimbleFeatureItem } from '#documents/item/feature.js';
import type { CompanionSelection } from '#types/components/ClassFeatureSelection.d.ts';
import type { ClassFeatureIndex } from '#utils/classProgression/getClassFeatures.ts';
import FeatureOptionPickerStateHarness from '../../../../../../tests/harnesses/FeatureOptionPickerStateHarness.svelte';
// @ts-expect-error - Svelte component default export is provided by the Svelte compiler
import LevelUpFeatureOptionPicker from '../LevelUpFeatureOptionPicker.svelte';

interface LevelUpOptionInput {
	id: string;
	label?: string;
	applyAtLevels?: number[];
	selectionGroups?: string[];
	selectionCount?: number;
	rules?: Array<Record<string, unknown>>;
}

/** Build a minimal feature document with the fields the factory reads. */
function createFeature(options: LevelUpOptionInput[], classId = 'berserker'): NimbleFeatureItem {
	return {
		name: 'Test Option Feature',
		uuid: 'Item.test-option-feature',
		system: {
			class: classId,
			levelUpOptions: options.map((o) => ({
				id: o.id,
				label: o.label ?? o.id,
				applyAtLevels: o.applyAtLevels ?? [],
				selectionGroups: o.selectionGroups ?? [],
				selectionCount: o.selectionCount ?? 1,
				rules: o.rules ?? [],
			})),
		},
	} as unknown as NimbleFeatureItem;
}

interface PoolEntry {
	uuid: string;
	name: string;
	group: string;
}

/**
 * Build the pre-built class-feature index the picker now consumes, and back `fromUuid`
 * with the matching in-memory documents. Returns the index plus a restore function.
 */
function setupPool(
	entries: PoolEntry[],
	classId = 'berserker',
): { index: ClassFeatureIndex; restore: () => void } {
	const g = globalThis as unknown as { fromUuid?: (uuid: string) => Promise<unknown> };
	const docsByUuid = new Map(
		entries.map((e) => [e.uuid, { uuid: e.uuid, name: e.name, system: {} }]),
	);
	const originalFromUuid = g.fromUuid;
	g.fromUuid = async (uuid: string) => docsByUuid.get(uuid) ?? null;

	// Class features are indexed under the class key; a single level suffices since the
	// picker collects pool members across every level the class offers them.
	const indexEntries = entries.map((e) => ({
		uuid: e.uuid,
		group: e.group,
		selectionCountByLevel: {},
	}));
	const index: ClassFeatureIndex = new Map([[classId, new Map([[1, indexEntries]])]]);

	return {
		index,
		restore: () => {
			g.fromUuid = originalFromUuid;
		},
	};
}

describe('createFeatureOptionPickerState', () => {
	let restore: (() => void) | null = null;

	afterEach(() => {
		restore?.();
		restore = null;
	});

	it('auto-selects the sole applicable option', async () => {
		const onSelect = vi.fn();
		render(FeatureOptionPickerStateHarness, {
			props: {
				feature: createFeature([{ id: 'only-option' }]),
				levelingTo: 4,
				selectedOptionId: null,
				onSelect,
				onSubItemSelect: vi.fn(),
			},
		});

		await waitFor(() => expect(onSelect).toHaveBeenCalledWith('only-option'));
	});

	it('does not auto-select when more than one option applies', async () => {
		const onSelect = vi.fn();
		const { getByTestId } = render(FeatureOptionPickerStateHarness, {
			props: {
				feature: createFeature([{ id: 'a' }, { id: 'b' }]),
				levelingTo: 4,
				selectedOptionId: null,
				onSelect,
				onSubItemSelect: vi.fn(),
			},
		});

		await waitFor(() => expect(getByTestId('option-count').textContent).toBe('2'));
		expect(getByTestId('is-single').textContent).toBe('false');
		expect(onSelect).not.toHaveBeenCalled();
	});

	it('filters options by applyAtLevels and auto-selects the one that applies', async () => {
		const onSelect = vi.fn();
		const { getByTestId } = render(FeatureOptionPickerStateHarness, {
			props: {
				feature: createFeature([
					{ id: 'at-four', applyAtLevels: [4] },
					{ id: 'at-six', applyAtLevels: [6] },
				]),
				levelingTo: 4,
				selectedOptionId: null,
				onSelect,
				onSubItemSelect: vi.fn(),
			},
		});

		await waitFor(() => expect(getByTestId('option-count').textContent).toBe('1'));
		expect(onSelect).toHaveBeenCalledWith('at-four');
		expect(onSelect).not.toHaveBeenCalledWith('at-six');
	});

	it('auto-selects the sub-item when the available pool exactly matches the required count', async () => {
		const { index, restore: r } = setupPool([
			{ uuid: 'Item.sole-pick', name: 'Sole Pick', group: 'weapon-mastery' },
		]);
		restore = r;
		const onSubItemSelect = vi.fn();

		render(FeatureOptionPickerStateHarness, {
			props: {
				feature: createFeature([
					{ id: 'opt', selectionGroups: ['weapon-mastery'], selectionCount: 1 },
				]),
				levelingTo: 14,
				selectedOptionId: 'opt',
				selectedSubItemUuids: [],
				classFeatureIndex: index,
				onSelect: vi.fn(),
				onSubItemSelect,
			},
		});

		await waitFor(() => expect(onSubItemSelect).toHaveBeenCalledWith('Item.sole-pick'));
	});

	it('does not auto-select sub-items when the pool is larger than the required count', async () => {
		const { index, restore: r } = setupPool([
			{ uuid: 'Item.pick-a', name: 'Pick A', group: 'weapon-mastery' },
			{ uuid: 'Item.pick-b', name: 'Pick B', group: 'weapon-mastery' },
		]);
		restore = r;
		const onSubItemSelect = vi.fn();

		const { getByTestId } = render(FeatureOptionPickerStateHarness, {
			props: {
				feature: createFeature([
					{ id: 'opt', selectionGroups: ['weapon-mastery'], selectionCount: 1 },
				]),
				levelingTo: 6,
				selectedOptionId: 'opt',
				selectedSubItemUuids: [],
				classFeatureIndex: index,
				onSelect: vi.fn(),
				onSubItemSelect,
			},
		});

		await waitFor(() => expect(getByTestId('loaded-count').textContent).toBe('2'));
		expect(onSubItemSelect).not.toHaveBeenCalled();
	});

	it('shows the features of a group that have no class', async () => {
		const { index, restore: r } = setupPool(
			[
				{ uuid: 'Item.trick-a', name: 'Trick A', group: 'shared-tricks' },
				{ uuid: 'Item.trick-b', name: 'Trick B', group: 'shared-tricks' },
			],
			'shared-tricks',
		);
		restore = r;

		const { getByTestId } = render(FeatureOptionPickerStateHarness, {
			props: {
				feature: createFeature([{ id: 'opt', selectionGroups: ['shared-tricks'] }]),
				levelingTo: 6,
				selectedOptionId: 'opt',
				selectedSubItemUuids: [],
				classFeatureIndex: index,
				onSelect: vi.fn(),
				onSubItemSelect: vi.fn(),
			},
		});

		await waitFor(() => expect(getByTestId('loaded-count').textContent).toBe('2'));
	});

	it("uses the character's class when the feature with the options has no class", async () => {
		const { index, restore: r } = setupPool([
			{ uuid: 'Item.trick-a', name: 'Trick A', group: 'berserker-tricks' },
			{ uuid: 'Item.trick-b', name: 'Trick B', group: 'berserker-tricks' },
		]);
		restore = r;

		const { getByTestId } = render(FeatureOptionPickerStateHarness, {
			props: {
				feature: createFeature([{ id: 'opt', selectionGroups: ['berserker-tricks'] }], ''),
				classIdentifier: 'berserker',
				levelingTo: 6,
				selectedOptionId: 'opt',
				selectedSubItemUuids: [],
				classFeatureIndex: index,
				onSelect: vi.fn(),
				onSubItemSelect: vi.fn(),
			},
		});

		await waitFor(() => expect(getByTestId('loaded-count').textContent).toBe('2'));
	});

	it('ignores features that load after the player picks another option', async () => {
		const entry = (uuid: string, group: string) => ({ uuid, group, selectionCountByLevel: {} });
		const index: ClassFeatureIndex = new Map([
			['berserker', new Map([[1, [entry('Item.a', 'group-a'), entry('Item.b', 'group-b')]]])],
		]);
		const finishLoad = new Map<string, () => void>();
		vi.stubGlobal(
			'fromUuid',
			(uuid: string) =>
				new Promise((resolve) => finishLoad.set(uuid, () => resolve({ uuid, system: {} }))),
		);
		onTestFinished(() => {
			vi.unstubAllGlobals();
		});
		const onSubItemSelect = vi.fn();

		const { rerender } = render(FeatureOptionPickerStateHarness, {
			props: {
				feature: createFeature([
					{ id: 'a', selectionGroups: ['group-a'] },
					{ id: 'b', selectionGroups: ['group-b'] },
				]),
				levelingTo: 6,
				selectedOptionId: 'a',
				classFeatureIndex: index,
				onSelect: vi.fn(),
				onSubItemSelect,
			},
		});
		await waitFor(() => expect(finishLoad.has('Item.a')).toBe(true));

		await rerender({ selectedOptionId: 'b' });
		await waitFor(() => expect(finishLoad.has('Item.b')).toBe(true));

		finishLoad.get('Item.a')?.();
		await new Promise((resolve) => setTimeout(resolve));
		finishLoad.get('Item.b')?.();

		await waitFor(() => expect(onSubItemSelect).toHaveBeenCalledWith('Item.b'));
		expect(onSubItemSelect).not.toHaveBeenCalledWith('Item.a');
	});
});

/**
 * Guards the Shepherd's level-5 "Choose 2 Sacred Graces" against a silent regression.
 *
 * The class-progression suites simulate the level-up flow, so they can agree with the
 * compendium while the dialog still asks for one pick. This drives the REAL picker state
 * with the REAL compendium document, which is the pair that decides what a player sees.
 */
describe('createFeatureOptionPickerState — Shepherd Sacred Graces (real compendium data)', () => {
	const SACRED_GRACES_PATH = join(
		process.cwd(),
		'packs/classFeatures/core/shepherd/shepherd-progression/sacred-graces.json',
	);

	function loadSacredGraces(): NimbleFeatureItem {
		const doc = JSON.parse(readFileSync(SACRED_GRACES_PATH, 'utf-8'));
		return { name: doc.name, uuid: `Item.${doc._id}`, system: doc.system } as NimbleFeatureItem;
	}

	async function renderAtLevel(level: number) {
		const feature = loadSacredGraces();
		const applicable = feature.system.levelUpOptions.filter((opt) =>
			opt.applyAtLevels.includes(level),
		);
		expect(applicable, `exactly one option must apply at level ${level}`).toHaveLength(1);

		const { getByTestId } = render(FeatureOptionPickerStateHarness, {
			props: {
				feature,
				levelingTo: level,
				selectedOptionId: applicable[0].id,
				onSelect: vi.fn(),
				onSubItemSelect: vi.fn(),
			},
		});

		await waitFor(() => expect(getByTestId('option-count').textContent).toBe('1'));
		return getByTestId;
	}

	it('asks for 2 picks when leveling to 5', async () => {
		const getByTestId = await renderAtLevel(5);
		expect(getByTestId('sub-selection-count').textContent).toBe('2');
	});

	for (const level of [9, 13]) {
		it(`asks for 1 pick when leveling to ${level}`, async () => {
			const getByTestId = await renderAtLevel(level);
			expect(getByTestId('sub-selection-count').textContent).toBe('1');
		});
	}
});

/**
 * The count alone does not tell a player what they are picking; the option's own label does.
 * The picker only drew the label when the level offered a choice between options, which is
 * never at the Shepherd's level 5.
 */
describe('LevelUpFeatureOptionPicker — option label', () => {
	it('shows the sole applicable option label instead of the "choose one" hint', () => {
		const feature = createFeature([
			{ id: 'sacred-grace-initial', label: 'Choose 2 Sacred Graces', applyAtLevels: [5] },
			{ id: 'sacred-grace', label: 'Choose a Sacred Grace', applyAtLevels: [9, 13] },
		]);

		const { getByText, queryByText } = render(LevelUpFeatureOptionPicker, {
			props: {
				feature,
				classIdentifier: 'berserker',
				levelingTo: 5,
				selectedOptionId: 'sacred-grace-initial',
				selectedSubItemUuids: [],
				ownedItemUuids: new Set<string>(),
				classFeatureIndex: null,
				onSelect: vi.fn(),
				onSubItemSelect: vi.fn(),
			},
		});

		expect(getByText('Choose 2 Sacred Graces')).toBeTruthy();
		expect(queryByText('(Choose one)')).toBeNull();
	});

	it('keeps the "choose one" hint when the level offers alternatives', () => {
		const feature = createFeature([
			{ id: 'pool-pick', label: 'Choose a Combat Ability', applyAtLevels: [6] },
			{ id: 'flat-bonus', label: '+1 Max Combat Die', applyAtLevels: [6] },
		]);

		const { getByText } = render(LevelUpFeatureOptionPicker, {
			props: {
				feature,
				classIdentifier: 'berserker',
				levelingTo: 6,
				selectedOptionId: null,
				selectedSubItemUuids: [],
				ownedItemUuids: new Set<string>(),
				classFeatureIndex: null,
				onSelect: vi.fn(),
				onSubItemSelect: vi.fn(),
			},
		});

		expect(getByText('(Choose one)')).toBeTruthy();
		expect(getByText('Choose a Combat Ability')).toBeTruthy();
	});
});

describe('LevelUpFeatureOptionPicker, a feature group that a rule replaces', () => {
	it('offers the replacing group with the label of the rule', async () => {
		const { index, restore } = setupPool(
			[
				{ uuid: 'Item.tactic', name: 'Heavy Strike', group: 'combat-tactics' },
				{ uuid: 'Item.order-a', name: 'Face Me', group: 'commanders-orders' },
				{ uuid: 'Item.order-b', name: 'Reposition', group: 'commanders-orders' },
			],
			'commander',
		);
		onTestFinished(restore);

		const { findByText, getByText, queryByText } = render(LevelUpFeatureOptionPicker, {
			props: {
				feature: createFeature(
					[
						{
							id: 'combat-tactic',
							label: 'Choose a Combat Tactic',
							applyAtLevels: [4],
							selectionGroups: ['combat-tactics'],
						},
					],
					'commander',
				),
				classIdentifier: 'commander',
				levelingTo: 4,
				selectedOptionId: 'combat-tactic',
				selectedSubItemUuids: [],
				ownedItemUuids: new Set<string>(),
				classFeatureIndex: index,
				featureGroupReplacements: new Map([
					[
						'combat-tactics',
						{ groups: ['commanders-orders'], label: "Choose a Commander's Order" },
					],
				]),
				onSelect: vi.fn(),
				onSubItemSelect: vi.fn(),
			},
		});

		expect(await findByText('Face Me')).toBeTruthy();
		expect(getByText('Reposition')).toBeTruthy();
		expect(getByText("Choose a Commander's Order")).toBeTruthy();
		expect(queryByText('Heavy Strike')).toBeNull();
		expect(queryByText('Choose a Combat Tactic')).toBeNull();
	});
});

describe('LevelUpFeatureOptionPicker, nothing left to offer', () => {
	it('says so, and names the feature whose rule replaced the group', async () => {
		const { index, restore } = setupPool(
			[{ uuid: 'Item.order-a', name: 'Face Me', group: 'commanders-orders' }],
			'commander',
		);
		onTestFinished(restore);

		const { findByText, queryByRole } = render(LevelUpFeatureOptionPicker, {
			props: {
				feature: createFeature(
					[
						{
							id: 'mastery',
							label: 'Choose a Weapon Mastery',
							selectionGroups: ['weapon-mastery'],
						},
					],
					'commander',
				),
				classIdentifier: 'commander',
				levelingTo: 10,
				selectedOptionId: 'mastery',
				selectedSubItemUuids: [],
				ownedItemUuids: new Set<string>(['Item.order-a']),
				classFeatureIndex: index,
				featureGroupReplacements: new Map([
					[
						'weapon-mastery',
						{
							groups: ['commanders-orders'],
							label: "Choose a Commander's Order",
							source: 'Arcane Command',
						},
					],
				]),
				onSelect: vi.fn(),
				onSubItemSelect: vi.fn(),
			},
		});

		expect(
			await findByText('Nothing left to choose. See Arcane Command for other choices.'),
		).toBeTruthy();
		expect(queryByRole('button', { name: /^Select / })).toBeNull();
	});
});

describe('Companion level-up choices', () => {
	it('renders one expandable row per size with the configured abilities and an independent trade', async () => {
		const root = join(
			process.cwd(),
			'packs/classFeatures/core/hunter/hunter-subclasses/beastmaster',
		);
		const load = (file: string) => JSON.parse(readFileSync(join(root, `${file}.json`), 'utf8'));
		const feature = load('beastmaster');
		feature.uuid = 'Item.beast';
		const companion = {
			abilityLabel: () => undefined,
			picks: () => ({
				group: 'Thrill of the Hunt',
				items: [
					{ id: 'a', name: 'Decoy', level: 2, description: '<p>Dodge a blow.</p>' },
					{ id: 'b', name: 'Fleet Feet', level: 2, description: '<p>Run fast.</p>' },
				],
			}),
			get: () => undefined,
			update: vi.fn(),
		};
		const docs = new Map<string, NimbleFeatureItem>();
		for (const key of [
			'small-keen-eyes',
			'medium-ferocious',
			'large-alpha-protector',
			...['small', 'medium', 'large'].flatMap((size) => [
				`${size}-protect-me`,
				`${size}-go-for-the-throat`,
			]),
		]) {
			const doc = load(key);
			docs.set(doc._id, doc);
		}
		vi.stubGlobal('fromUuid', async (uuid: string) => docs.get(uuid.split('.').at(-1)!));
		onTestFinished(() => {
			vi.unstubAllGlobals();
		});
		const onSelect = vi.fn();
		const props = {
			feature,
			companion,
			classIdentifier: 'hunter',
			levelingTo: 3,
			selectedOptionId: null as string | null,
			selectedSubItemUuids: [],
			ownedItemUuids: new Set<string>(),
			classFeatureIndex: null,
			onSelect,
			onSubItemSelect: vi.fn(),
		};
		const { container, getByText, rerender } = render(LevelUpFeatureOptionPicker, {
			props,
		});
		await waitFor(() =>
			expect(container.querySelectorAll('.feature-row.selectable')).toHaveLength(3),
		);
		for (const [size, ability] of [
			['Small', 'Keen Eyes'],
			['Medium', 'Ferocious'],
			['Large', 'Alpha Protector'],
		]) {
			const label = getByText(`${size} companion`);
			await fireEvent.click(label);
			expect(getByText(ability)).toBeTruthy();
			expect(getByText('Go for the Throat!')).toBeTruthy();
			expect(getByText('Protect Me!')).toBeTruthy();
			expect(label.closest('.feature-row')?.getAttribute('aria-expanded')).toBe('true');
			await fireEvent.click(label);
		}
		expect(onSelect).not.toHaveBeenCalled();
		await fireEvent.click(container.querySelector('.feature-row.selectable .select-button')!);
		expect(onSelect).toHaveBeenCalledWith('small');
		await rerender({ selectedOptionId: 'small' });
		expect(container.querySelectorAll('.feature-row.selectable')).toHaveLength(0);
		expect(container.textContent).not.toContain('Medium companion');
		const refresh = async () => {
			const value: CompanionSelection = companion.update.mock.lastCall![1];
			await rerender({ companion: { ...companion, get: () => value } });
			return value;
		};
		const animal = container.querySelector<HTMLSelectElement>('.animal select')!;
		expect(animal.value).toBe('');
		expect(animal.querySelector('option[value="Hawk"]')).toBeTruthy();
		await fireEvent.change(animal, { target: { selectedIndex: animal.options.length - 1 } });
		const custom = container.querySelector<HTMLInputElement>('.animal input')!;
		expect(custom.value).toBe('');
		await fireEvent.input(custom, { target: { value: 'Owl' } });
		expect((await refresh()).creature).toBe('Owl');
		await fireEvent.click(container.querySelector('.animal button')!);
		expect((await refresh()).creature).toBe('');
		const list = container.querySelector<HTMLSelectElement>('.animal select')!;
		await fireEvent.change(list, { target: { value: 'Hawk' } });
		expect((await refresh()).creature).toBe('Hawk');
		const name = container.querySelector<HTMLInputElement>('.profile > label input')!;
		expect(name.value).toBe('');
		await fireEvent.input(name, { target: { value: 'Ash' } });
		expect((await refresh()).name).toBe('Ash');

		const summaries = container.querySelectorAll('summary');
		expect(summaries).toHaveLength(5);
		expect(summaries[0].textContent).toContain('Decoy');
		expect(summaries[1].textContent).toContain('Fleet Feet');
		await fireEvent.click(summaries[0]);
		expect(getByText('Dodge a blow.')).toBeTruthy();
		expect(summaries[2].querySelector('.included')).toBeTruthy();
		const [attack, protect] = feature.system.levelUpOptions[0].companion.abilities;
		const menus = container.querySelectorAll('.replace select');
		expect(menus).toHaveLength(2);
		const swap = async (index: number, value: string) => {
			await fireEvent.change(menus[index], { target: { value } });
			return (await refresh()).swaps;
		};
		expect(await swap(0, 'b')).toEqual(new Map([['b', attack]]));
		expect(summaries[3].querySelector('.selected')).toBeTruthy();
		expect(menus[1].querySelector('option[value="b"]:disabled')).toBeTruthy();
		expect(await swap(1, 'a')).toEqual(
			new Map([
				['b', attack],
				['a', protect],
			]),
		);
		expect(await swap(0, '')).toEqual(new Map([['a', protect]]));
		expect(summaries[3].querySelector('.selected')).toBeNull();
		expect(menus[1].querySelector('option[value="b"]:disabled')).toBeNull();
		expect(await swap(1, 'b')).toEqual(new Map([['b', protect]]));
		await fireEvent.click(container.querySelector('.companion .size')!);
		expect(onSelect).toHaveBeenLastCalledWith('small');
		await rerender({ selectedOptionId: null });
		expect(container.querySelectorAll('.feature-row.selectable')).toHaveLength(3);
		await fireEvent.click(container.querySelectorAll('.feature-row.selectable .select-button')[1]);
		expect(onSelect).toHaveBeenLastCalledWith('medium');
	});
});
