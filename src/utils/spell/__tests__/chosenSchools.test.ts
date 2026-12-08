import { describe, expect, it } from 'vitest';
import {
	chosenSchoolUpdates,
	schoolChoicesMadeAt,
	storeChosenSchoolsOnSource,
} from '../chosenSchools.js';

const choice = (id: string, extra: Record<string, unknown> = {}) => ({
	type: 'grantSpells',
	id,
	mode: 'selectSchool',
	schools: ['fire', 'ice'],
	...extra,
});

describe('storeChosenSchoolsOnSource', () => {
	const stored = (rules: unknown[], choices: Map<string, string[]>) => {
		const source = { system: { rules } };
		storeChosenSchoolsOnSource(source, choices);
		return source.system.rules;
	};

	it('puts the chosen schools on the school choice rule with that id', () => {
		const rules = [choice('a'), { type: 'grantSpells', id: 'b', mode: 'auto', schools: ['wind'] }];
		expect(stored(rules, new Map([['a', ['ice']]]))).toEqual([
			choice('a', { chosenSchools: ['ice'] }),
			rules[1],
		]);
	});

	it('leaves a rule that is not a school choice, even with that id', () => {
		const rules = [{ type: 'grantSpells', id: 'a', mode: 'selectSpell', schools: ['fire'] }];
		expect(stored(rules, new Map([['a', ['fire']]]))).toBe(rules);
	});

	it('leaves the rules when no rule changes, and a source with no rules', () => {
		const rules = [choice('a', { chosenSchools: ['ice'] })];
		expect(stored(rules, new Map([['a', ['ice']]]))).toBe(rules);
		const empty = {};
		storeChosenSchoolsOnSource(empty, new Map([['a', ['ice']]]));
		expect(empty).toEqual({});
	});
});

describe('chosenSchoolUpdates', () => {
	const item = (id: string, rules: unknown[]) => ({ id, system: { rules } });

	it('stores the choice on each item that holds the rule', () => {
		const feature = item('f1', [choice('a')]);
		const other = item('f2', [choice('z')]);

		expect(chosenSchoolUpdates([feature, other], new Map([['a', ['fire']]]))).toEqual([
			{ _id: 'f1', 'system.rules': [choice('a', { chosenSchools: ['fire'] })] },
		]);
	});

	it('stores nothing when there is no choice', () => {
		expect(chosenSchoolUpdates([item('f1', [choice('a')])], new Map())).toEqual([]);
	});
});

describe('schoolChoicesMadeAt', () => {
	const item = (rules: unknown[]) => ({ id: 'f1', system: { rules } });

	it('names the choices made at the level, to take back', () => {
		const atThree = choice('a', { predicate: { level: { min: 3 } }, chosenSchools: ['ice'] });
		const atOne = choice('b', { predicate: { level: { min: 1 } }, chosenSchools: ['fire'] });

		expect(schoolChoicesMadeAt([item([atThree, atOne])], 3)).toEqual(new Map([['a', []]]));
	});

	it('names nothing when no choice was made at that level', () => {
		const rules = [choice('a', { predicate: { level: { min: 3 } } })];
		expect(schoolChoicesMadeAt([item(rules)], 3)).toEqual(new Map());
	});
});
