import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Predicate } from '../../../etc/Predicate.js';
import { SituationalRollModeRule } from '../situationalRollMode.js';

const PARAGON_OF_POWER =
	'packs/classFeatures/core/oathsworn/oathsworn-subclasses/oathbreaker/paragon-of-power.json';
const PARAGON_OF_VIRTUE =
	'packs/classFeatures/core/oathsworn/oathsworn-progression/paragon-of-virtue.json';

type PackRule = Record<string, unknown> & { type: string; predicate: object };

const rulesOf = (file: string) =>
	(JSON.parse(readFileSync(resolve(file), 'utf8')) as { system: { rules: PackRule[] } }).system
		.rules;

function rollModeRule(raw: PackRule): SituationalRollModeRule {
	const rule = new SituationalRollModeRule(raw as never, { parent: undefined, strict: false });
	// The mock DataModel does not assign source data onto the instance.
	Object.assign(rule, raw);
	return rule;
}

describe('Paragon of Power', () => {
	const rules = rulesOf(PARAGON_OF_POWER);

	it('offers advantage on Might checks to intimidate', () => {
		expect(rules).toEqual([
			expect.objectContaining({
				type: 'situationalRollMode',
				label: 'To intimidate',
				value: 1,
				checkType: 'skillCheck',
				skills: ['might'],
				predicate: {},
			}),
		]);
		const rule = rollModeRule(rules[0]);
		expect(rule.matchesRoll('skillCheck', 'might')).toBe(true);
		expect(rule.matchesRoll('skillCheck', 'influence')).toBe(false);
	});
});

describe('Paragon of Virtue', () => {
	const rules = rulesOf(PARAGON_OF_VIRTUE);
	const offered = (domain: string[]) =>
		rules.map((rule) => new Predicate(rule.predicate as never).test(domain));

	it('keeps both Influence options before a subclass and for the other two Oaths', () => {
		expect(rules).toHaveLength(2);
		expect(offered(['level:2'])).toEqual([true, true]);
		expect(offered(['level:5', 'subclass:oath-of-refuge'])).toEqual([true, true]);
		expect(offered(['level:5', 'subclass:oath-of-vengeance'])).toEqual([true, true]);
	});

	it('stops both for an Oathbreaker, whose Paragon of Power replaces it', () => {
		expect(offered(['level:5', 'subclass:oathbreaker'])).toEqual([false, false]);
		expect(offered(['level:3', 'subclass:oathbreaker'])).toEqual([false, false]);
	});
});
