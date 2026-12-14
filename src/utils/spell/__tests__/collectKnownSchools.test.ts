import { describe, expect, it } from 'vitest';
import type { RulesArray } from '#view/dialogs/spellGrantUtils.js';
import { collectKnownSchools } from '../collectKnownSchools.js';

describe('collectKnownSchools', () => {
	it('collects schools from auto-mode grantSpells rules', () => {
		const rules: RulesArray = [{ type: 'grantSpells', mode: 'auto', schools: ['fire', 'ice'] }];
		const knownSchools = new Set<string>();
		collectKnownSchools(rules, knownSchools);
		expect([...knownSchools].sort()).toEqual(['fire', 'ice']);
	});

	it('skips "known" sentinel values', () => {
		const rules: RulesArray = [{ type: 'grantSpells', mode: 'auto', schools: ['fire', 'known'] }];
		const knownSchools = new Set<string>();
		collectKnownSchools(rules, knownSchools);
		expect([...knownSchools]).toEqual(['fire']);
	});

	it('skips non-auto mode rules', () => {
		const rules: RulesArray = [{ type: 'grantSpells', mode: 'selectSchool', schools: ['fire'] }];
		const knownSchools = new Set<string>();
		collectKnownSchools(rules, knownSchools);
		expect(knownSchools.size).toBe(0);
	});

	it('includes rules with undefined mode (defaults to auto)', () => {
		const rules: RulesArray = [{ type: 'grantSpells', schools: ['lightning'] }];
		const knownSchools = new Set<string>();
		collectKnownSchools(rules, knownSchools);
		expect([...knownSchools]).toEqual(['lightning']);
	});

	it('skips non-grantSpells rules', () => {
		const rules: RulesArray = [{ type: 'otherRule', mode: 'auto', schools: ['fire'] }];
		const knownSchools = new Set<string>();
		collectKnownSchools(rules, knownSchools);
		expect(knownSchools.size).toBe(0);
	});

	it('counts a school the player chose as known', () => {
		const rules: RulesArray = [
			{
				type: 'grantSpells',
				mode: 'selectSchool',
				schools: ['fire', 'ice', 'radiant'],
				chosenSchools: ['ice'],
			},
		];
		const knownSchools = new Set<string>(['wind']);
		collectKnownSchools(rules, knownSchools);
		expect([...knownSchools].sort()).toEqual(['ice', 'wind']);
	});

	it('takes no school from a choice that is not made yet', () => {
		const rules: RulesArray = [
			{ type: 'grantSpells', mode: 'selectSchool', schools: ['fire'], chosenSchools: [] },
			{ type: 'grantSpells', mode: 'selectSchool', schools: ['ice'] },
		];
		const knownSchools = new Set<string>();
		collectKnownSchools(rules, knownSchools);
		expect(knownSchools.size).toBe(0);
	});

	it('counts a school picked in the open window before any rule stores it', () => {
		const rules: RulesArray = [
			{ type: 'grantSpells', id: 'pick', mode: 'selectSchool', schools: ['fire', 'ice'] },
			{
				type: 'grantSpells',
				id: 'done',
				mode: 'selectSchool',
				schools: ['wind', 'radiant'],
				chosenSchools: ['wind'],
			},
		];
		const picks = new Map([
			['pick', ['ice']],
			['other-item-rule', ['fire']],
		]);
		const knownSchools = new Set<string>();
		collectKnownSchools(rules, knownSchools, picks);
		expect([...knownSchools].sort()).toEqual(['ice', 'wind']);
	});

	it('accumulates into an existing set', () => {
		const rules: RulesArray = [{ type: 'grantSpells', mode: 'auto', schools: ['ice'] }];
		const knownSchools = new Set(['fire']);
		collectKnownSchools(rules, knownSchools);
		expect([...knownSchools].sort()).toEqual(['fire', 'ice']);
	});
});
