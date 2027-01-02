import { describe, expect, it } from 'vitest';
import type { SummonDefinition } from '#utils/summons/summonRules.js';
import { countForStep, definitionForStep } from '../summonFromCard.js';

const definition = (identifier: string): SummonDefinition => ({
	identifier,
	source: identifier,
	sourceId: identifier,
	sourceImg: '',
	creatureUuid: `Actor.${identifier}`,
	resolvedMax: null,
	rules: {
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
	},
});

describe('definitionForStep', () => {
	it('prefers the item on the card when two items define the same summon', () => {
		const first = definition('shadow');
		const second = { ...first, sourceId: 'second' };
		expect(definitionForStep([first, second], 'shadow', 'second')).toBe(second);
		expect(definitionForStep([first, second], '', 'second')).toBe(second);
		expect(definitionForStep([first, second], 'shadow')).toBeNull();
	});

	it('uses the rule the step names', () => {
		const summons = [definition('summon-shadow'), definition('greater-shadow')];

		expect(definitionForStep(summons, 'greater-shadow')?.identifier).toBe('greater-shadow');
	});

	it('uses the only rule when the step names none', () => {
		expect(definitionForStep([definition('summon-shadow')], '')?.identifier).toBe('summon-shadow');
	});

	it('refuses to guess between two rules when the step names none', () => {
		const summons = [definition('summon-shadow'), definition('greater-shadow')];

		expect(definitionForStep(summons, '')).toBeNull();
	});

	it('finds nothing when the named rule is not on the item', () => {
		expect(definitionForStep([definition('summon-shadow')], 'spark-buddy')).toBeNull();
	});

	it('finds nothing on an item with no summon rules at all', () => {
		expect(definitionForStep([], '')).toBeNull();
	});
});

describe('countForStep', () => {
	it('brings in one when the step says nothing', () => {
		expect(countForStep('', {})).toBe(1);
	});

	it('reads a plain number', () => {
		expect(countForStep('5', {})).toBe(5);
	});

	it('resolves a formula against the summoner', () => {
		// Greater Shadow explodes into 5 shadow minions, +1 per upcast step.
		expect(countForStep('@intelligence', { intelligence: 3 })).toBe(3);
	});

	it('never brings in less than one', () => {
		expect(countForStep('0', {})).toBe(1);
		expect(countForStep('-4', {})).toBe(1);
	});

	it('falls back to one when the formula will not resolve', () => {
		expect(countForStep('@missing', {})).toBe(1);
	});
});
