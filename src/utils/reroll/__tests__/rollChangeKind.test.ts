import { afterEach, describe, expect, it } from 'vitest';
import { isRollUseRule, type RerollRuleLike, rollChangeKindOf } from '../rerollEntries.js';

const testGlobals = globalThis as unknown as {
	game: { settings?: { get: (scope: string, key: string) => unknown } };
};

function setFeatureEffects(on: boolean): void {
	testGlobals.game.settings = {
		get: (_scope, key) => (key === 'automation.applyRuleEffects' ? on : true),
	};
}

describe('rollChangeKindOf', () => {
	it.each<[RerollRuleLike, string]>([
		[{ type: 'reroll' }, 'reroll'],
		[{ type: 'changeDie' }, 'change'],
		[{ type: 'makeCrit' }, 'crit'],
		[{ type: 'attackOutcome' }, 'crit'],
		[{ type: 'changeResult' }, 'result'],
		[{ type: 'critDice', rollEffect: 'critDice' }, 'effect'],
		[{ type: 'offerAttackBonus', rollEffect: 'offerBonus' }, 'effect'],
		[{ type: 'attackOutcome', rollEffect: 'critD20' }, 'effect'],
		[{ type: 'critDiceSave', rollEffect: 'critDiceSave' }, 'critDiceSave'],
		[{ type: 'keepAmount', rollEffect: 'keepAmount' }, 'keepAmount'],
		[{ type: 'optionWindow', rollEffect: 'optionWindow' }, 'optionWindow'],
	])('reads %o as %s', (rule, kind) => {
		expect(rollChangeKindOf(rule)).toBe(kind);
	});

	it.each(['reroll', 'change', 'crit', 'result'])(
		'runs the effect step for a stored roll effect %s, which no effect has',
		(rollEffect) => {
			expect(rollChangeKindOf({ type: 'attackOutcome', rollEffect } as RerollRuleLike)).toBe(
				'effect',
			);
		},
	);
});

describe('isRollUseRule', () => {
	afterEach(() => {
		delete testGlobals.game.settings;
	});

	it.each<[string | undefined, boolean, boolean]>([
		['reroll', true, true],
		['changeDie', true, true],
		['makeCrit', true, true],
		['changeResult', true, true],
		['critDiceSave', true, true],
		['offerAttackBonus', true, true],
		['keepAmount', true, true],
		['optionWindow', true, true],
		['attackOutcome', false, true],
		['critDice', false, true],
		['damageBack', false, false],
		['toString', false, false],
		[undefined, false, false],
	])('reads %s as %s with Feature Effects on and %s with them off', (type, on, off) => {
		setFeatureEffects(true);
		expect(isRollUseRule(type)).toBe(on);
		setFeatureEffects(false);
		expect(isRollUseRule(type)).toBe(off);
	});
});
