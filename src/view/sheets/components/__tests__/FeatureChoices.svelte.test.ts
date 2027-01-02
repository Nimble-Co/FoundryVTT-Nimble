import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import getClassFeaturesFromIndex from '#utils/classProgression/getClassFeatures.ts';
import planSubclassOptions from '#utils/classProgression/planSubclassOptions.ts';
import companionOptions from '#utils/summons/companionOptions.ts';
import FeatureChoices from '../FeatureChoices.svelte';

const key = (word: string) => game.i18n.localize(`NIMBLE.featureSheet.choices.${word}`);

function setup() {
	const update = vi.fn();
	const item = {
		name: 'Hearth Kin',
		reactive: { system: { levelUpOptions: [], rules: [{ id: 'prior', type: 'note' }] } },
		update,
	};
	const ui = render(FeatureChoices, { props: { item: item as never } });
	return {
		update,
		click: (word: string) => fireEvent.click(ui.getByText(key(word))),
		input: (word: string, value: string) =>
			fireEvent.input(ui.getByLabelText(key(word)), { target: { value } }),
		drop: (word: string, uuid: string) =>
			fireEvent.drop(ui.getByText(key(word)), {
				dataTransfer: { getData: () => JSON.stringify({ type: 'Item', uuid }) },
			}),
	};
}

afterEach(() => vi.unstubAllGlobals());

describe('homebrew class feature choices', () => {
	it('uses the authored groups and pick count on a class with a custom group identifier', async () => {
		const { update, click, input } = setup();
		await click('addFriends');
		await input('label', 'Choose your friends');
		await input('levels', '4, 7');
		await input('groups', 'sky-kin, valley-kin, sky-kin');
		await input('count', '3');
		await click('save');
		await waitFor(() => expect(update).toHaveBeenCalledOnce());
		const changes = update.mock.calls[0][0];
		expect(changes['system.rules']).toBeUndefined();
		const options = changes['system.levelUpOptions'];
		expect(options).toMatchObject([
			{ selectionGroups: ['sky-kin', 'valley-kin'], applyAtLevels: [4, 7], selectionCount: 3 },
		]);
		const feature = { type: 'feature', uuid: 'Item.friends', system: { levelUpOptions: options } };
		vi.stubGlobal('fromUuid', async () => feature);
		const result = await getClassFeaturesFromIndex(
			new Map([
				[
					'skykeeper',
					new Map([[4, [{ uuid: feature.uuid, group: 'custom', selectionCountByLevel: {} }]]]),
				],
			]),
			'skykeeper',
			4,
		);
		expect(result.optionFeatures).toEqual([feature]);
		expect(result.selectionGroups.size).toBe(0);
	});

	it('saves a permanent companion with one included feature and one optional exchange', async () => {
		vi.stubGlobal('fromUuidSync', (uuid: string) => ({ type: 'feature', name: uuid }));
		const { update, click, input, drop } = setup();
		await click('addCompanion');
		await input('label', 'Wind sprite');
		await input('creatures', 'Moth, Dragonfly');
		await input('creatureLabel', 'Form');
		await click('save');
		expect(update).not.toHaveBeenCalled();
		await drop('dropFeature', 'Item.wind');
		await drop('dropOptional', 'Item.shield');
		await input('tradeGroup', 'sky-tricks');
		await click('save');
		await waitFor(() => expect(update).toHaveBeenCalledOnce());
		const changes = update.mock.calls[0][0];
		expect(changes['system.rules']).toMatchObject([
			{ id: 'prior' },
			{ type: 'summon', presence: 'abstracted', broughtIn: 'permanent', maxActive: '1' },
		]);
		const options = changes['system.levelUpOptions'];
		const { base } = companionOptions(options, ['Item.wind']);
		expect(base).toMatchObject({
			label: 'Wind sprite',
			grants: ['Item.wind'],
			companion: {
				group: 'sky-tricks',
				count: 1,
				creatureLabel: 'Form',
				creatures: ['Moth', 'Dragonfly'],
				abilities: ['Item.shield'],
			},
		});
		const parent = { type: 'feature', uuid: 'Item.parent', system: { levelUpOptions: options } };
		const docs = [
			parent,
			...['Item.wind', 'Item.shield'].map((uuid) => ({ uuid, type: 'feature', system: {} })),
		];
		vi.stubGlobal('fromUuid', (uuid: string) => docs.find((doc) => doc.uuid === uuid));
		const entries = docs.map(({ uuid }) => ({
			uuid,
			group: 'ungrouped',
			selectionCountByLevel: {},
		}));
		const result = await getClassFeaturesFromIndex(
			new Map([['skykeeper', new Map([[4, entries]])]]),
			'skykeeper',
			4,
		);
		expect(result.optionFeatures).toEqual([parent]);
		expect(result.autoGrant).toEqual([]);
		const plan = planSubclassOptions({
			incoming: [parent],
			level: 4,
			owned: [
				{ id: 'pick', system: { group: 'sky-tricks' }, _stats: { compendiumSource: 'Item.mist' } },
			],
			history: [{ level: 2, grantedFeatureIds: ['pick'] }],
			selectedOptions: new Map([[parent.uuid, options[0].id]]),
			exchanges: new Map([[parent.uuid, new Map([['pick', 'Item.shield']])]]),
		});
		expect(plan.release).toEqual([{ id: 'pick', level: 2, uuid: 'Item.mist' }]);
		expect(plan.exchanged).toEqual(['Item.shield']);
	});
});
