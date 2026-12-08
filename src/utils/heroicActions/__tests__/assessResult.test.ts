import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Predicate } from '../../../etc/Predicate.js';
import { ChangeResultRule } from '../../../models/rules/changeResult.js';
import { assessOutcome } from '../assessResult.js';

const gameGlobal = globalThis as unknown as { game: { settings?: unknown } };

function d20Roll(total: number, d20: number) {
	return { total, terms: [{ faces: 20, results: [{ result: d20, active: true }] }] };
}

function bumblewiseRule() {
	const actor = {
		uuid: 'Actor.hero',
		getDomain: () => new Set<string>(),
		getFlag: () => undefined,
		system: { attributes: { wounds: { value: 0, max: 6 } } },
	};
	const item = {
		isEmbedded: true,
		actor,
		name: 'Bumblewise',
		uuid: 'Actor.hero.Item.bumblewise',
		getDomain: () => new Set<string>(),
	};
	const rule = new ChangeResultRule({ type: 'changeResult' } as never, {
		parent: item as unknown as foundry.abstract.DataModel.Any,
		strict: false,
	});
	Object.assign(rule, {
		id: 'rule-1',
		disabled: false,
		rolls: ['save', 'skillCheck'],
		saves: [],
		skills: [],
		abilities: [],
		usedBy: 'roller',
		relatedStat: 'will',
		otherCreature: new Predicate({}),
		predicate: new Predicate({}),
		change: 'countsAsNat20',
		formula: '',
		onlyIfLower: false,
		outcome: 'always',
	});
	Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
	return rule;
}

describe('assessOutcome', () => {
	let settings: unknown;

	beforeEach(() => {
		settings = gameGlobal.game.settings;
		gameGlobal.game.settings = { get: () => true };
	});

	afterEach(() => {
		gameGlobal.game.settings = settings;
	});

	const bumblewiseHero = () => ({ uuid: 'Actor.hero', rules: [bumblewiseRule()] });

	it('succeeds on a natural 1 on an Insight Assess with a rule that counts it as a natural 20', () => {
		expect(assessOutcome(d20Roll(-1, 1), bumblewiseHero(), 'insight').isSuccess).toBe(true);
	});

	it('fails on a natural 1 with a total of 13 on a skill the rule does not cover', () => {
		expect(assessOutcome(d20Roll(13, 1), bumblewiseHero(), 'might').isSuccess).toBe(false);
	});

	it('fails on a natural 1 with a total of 13 with no such rule', () => {
		expect(
			assessOutcome(d20Roll(13, 1), { uuid: 'Actor.hero', rules: [] }, 'insight').isSuccess,
		).toBe(false);
	});

	it('reads the total against the Assess DC', () => {
		expect(assessOutcome(d20Roll(12, 9), null, 'insight').isSuccess).toBe(true);
		expect(assessOutcome(d20Roll(11, 9), null, 'insight').isSuccess).toBe(false);
	});

	it('succeeds on a natural 20 with a total of 11', () => {
		expect(assessOutcome(d20Roll(11, 20), null, 'might').isSuccess).toBe(true);
	});

	it('names the feature when its natural 20 makes the Assess succeed', () => {
		expect(assessOutcome(d20Roll(1, 3), bumblewiseHero(), 'insight')).toEqual({
			isSuccess: true,
			countsAsNat20Feature: 'Bumblewise',
		});
	});

	it('names no feature when a rolled natural 20 makes the Assess succeed', () => {
		expect(assessOutcome(d20Roll(-1, 20), bumblewiseHero(), 'insight')).toEqual({
			isSuccess: true,
			countsAsNat20Feature: null,
		});
	});
});
