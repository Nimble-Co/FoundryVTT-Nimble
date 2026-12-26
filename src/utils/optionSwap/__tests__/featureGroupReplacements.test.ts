import { describe, expect, it } from 'vitest';
import {
	featureGroupReplacementsOf,
	replacedOption,
	replaceFeatureGroups,
} from '../featureGroupReplacements.js';

const rule = (group: string, groups: string[], { label = '', applies = true } = {}) => ({
	type: 'replaceFeatureGroup',
	group,
	groups,
	label,
	appliesTo: () => applies,
});

describe('featureGroupReplacementsOf', () => {
	it('reads each Replace Feature Group rule of the hero that applies now', () => {
		const actor = {
			rules: [
				rule('tactics', ['orders'], { label: 'Choose an order' }),
				rule('masteries', ['spells'], { applies: false }),
				{ type: 'speedBonus' },
			],
		};

		expect([...featureGroupReplacementsOf(actor)]).toEqual([
			['tactics', { groups: ['orders'], label: 'Choose an order', source: '' }],
		]);
	});

	it('names the item whose rule replaces the group', () => {
		const actor = {
			rules: [{ ...rule('tactics', ['orders']), parentDocument: { name: 'Arcane Command' } }],
		};

		expect(featureGroupReplacementsOf(actor).get('tactics')?.source).toBe('Arcane Command');
	});

	it('keeps the first rule for a group, and leaves out a rule that names no group', () => {
		const actor = {
			rules: [rule('tactics', ['orders']), rule('tactics', ['spells']), rule('tactics', [])],
		};

		expect(featureGroupReplacementsOf(actor).get('tactics')?.groups).toEqual(['orders']);
	});
});

describe('replaceFeatureGroups', () => {
	const replacements = new Map([['tactics', { groups: ['orders'], label: '' }]]);

	it('puts the new groups in place of a replaced group, each group once', () => {
		expect(replaceFeatureGroups(['tactics', 'orders'], replacements)).toEqual(['orders']);
		expect(replaceFeatureGroups(['tactics'], replacements)).toEqual(['orders']);
	});

	it('leaves the other groups as they are', () => {
		expect(replaceFeatureGroups(['masteries'], replacements)).toEqual(['masteries']);
	});
});

describe('replacedOption', () => {
	const option = { id: 'tactic', label: 'Choose a tactic', selectionGroups: ['tactics'] };

	it('offers the new groups, with the label of the rule when it has one', () => {
		const replacements = new Map([['tactics', { groups: ['orders'], label: 'Choose an order' }]]);

		expect(replacedOption(option, replacements)).toEqual({
			id: 'tactic',
			label: 'Choose an order',
			selectionGroups: ['orders'],
		});
	});

	it('keeps its own label when the rule has none, and an option that is not replaced stays the same', () => {
		const replacements = new Map([['tactics', { groups: ['orders'], label: '' }]]);

		expect(replacedOption(option, replacements).label).toBe('Choose a tactic');
		expect(replacedOption(option, new Map())).toBe(option);
	});
});
