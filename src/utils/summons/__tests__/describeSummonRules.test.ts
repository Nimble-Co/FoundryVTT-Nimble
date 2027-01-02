import { describe, expect, it } from 'vitest';
import describeSummonRules from '../describeSummonRules.js';
import type { SummonRules } from '../summonRules.js';

const unstated: SummonRules = {
	presence: null,
	broughtIn: null,
	statedEnd: '',
	controlInCombat: null,
	controlOutOfCombat: null,
	turnTiming: null,
	commandCost: null,
	commandsPerTurn: null,
	actionsPerTurn: null,
	disposition: null,
	onSceneChange: null,
	whenUncommanded: null,
	maxActive: '',
	atCap: 'ask',
	endConditions: [],
};

const lineFor = (rules: SummonRules, field: string, resolvedMax: number | null = null) => {
	const line = describeSummonRules(rules, resolvedMax).find((entry) => entry.field === field);
	if (!line) throw new Error(`no line for ${field}`);
	return line;
};

describe('describeSummonRules', () => {
	it('asks the GM for every rule the feature does not state', () => {
		const lines = describeSummonRules(unstated, null);
		const asking = lines.filter((line) => line.asksGm).map((line) => line.field);

		expect(asking).toEqual([
			'presence',
			'broughtIn',
			'controlInCombat',
			'controlOutOfCombat',
			'turnTiming',
			'commandCost',
			'commandsPerTurn',
			'actionsPerTurn',
			'disposition',
			'onSceneChange',
			'whenUncommanded',
			'endConditions',
		]);
	});

	it('reads a stated command cost of 0 as free, not as a question for the GM', () => {
		const free = lineFor({ ...unstated, commandCost: 0 }, 'commandCost');

		expect(free.asksGm).toBe(false);
		expect(free.value).toBe('0');
	});

	it('reads a duration the clock cannot count as the feature wrote it', () => {
		const night = lineFor({ ...unstated, statedEnd: '1 night' }, 'endConditions');

		expect(night.asksGm).toBe(false);
		expect(night.value).toBe('1 night');
	});

	it('does not ask when a companion that stays with you ends', () => {
		const beast: SummonRules = { ...unstated, broughtIn: 'permanent', presence: 'abstracted' };

		expect(describeSummonRules(beast, null).some((line) => line.field === 'endConditions')).toBe(
			false,
		);
	});

	it('stops asking about the end once the feature states one', () => {
		const stated: SummonRules = {
			...unstated,
			endConditions: [{ kind: 'event', event: 'combatEnd' } as SummonRules['endConditions'][0]],
		};

		expect(describeSummonRules(stated, null).some((line) => line.field === 'endConditions')).toBe(
			false,
		);
	});

	it('reports the resolved cap rather than its formula', () => {
		const line = lineFor({ ...unstated, maxActive: 'min(@intelligence, @level)' }, 'maxActive', 3);

		expect(line.value).toContain('3');
		expect(line.asksGm).toBe(false);
	});

	it('says there is no limit when the feature sets no cap', () => {
		const line = lineFor(unstated, 'maxActive', null);

		expect(line.asksGm).toBe(false);
	});

	it('describes a fully abstracted companion without asking for a token', () => {
		const beast: SummonRules = {
			...unstated,
			presence: 'abstracted',
			controlInCombat: 'summoner',
		};

		expect(lineFor(beast, 'presence').asksGm).toBe(false);
		expect(lineFor(beast, 'controlInCombat').asksGm).toBe(false);
	});
});
