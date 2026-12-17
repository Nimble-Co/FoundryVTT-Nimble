import { describe, expect, it } from 'vitest';
import { packRuleFailures, readItem, rulesOfType } from '../../../../tests/fixtures/packContent.js';

const BACKGROUNDS = 'packs/backgrounds/core';

const skillRule = (label: string, skills: string[]) =>
	expect.objectContaining({ label, value: 1, checkType: 'skillCheck', skills });

const abilityRule = (label: string) =>
	expect.objectContaining({ label, value: 1, checkType: 'abilityCheck', abilities: ['all'] });

describe.each([
	[
		'ear-to-the-ground',
		[skillRule('Gossip, recent events', ['all']), abilityRule('Gossip, recent events')],
	],
	['history-buff', [skillRule('Over 100 years ago', ['lore'])]],
	['taste-for-the-finer-things', [skillRule('With the upper class', ['influence'])]],
	[
		'tradesmanartisan',
		[skillRule('Related to your profession', ['all']), abilityRule('Related to your profession')],
	],
])('%s', (file, rules) => {
	const background = readItem(`${BACKGROUNDS}/${file}.json`);

	it('ships valid rules', async () => {
		expect(await packRuleFailures(background)).toEqual([]);
	});

	it('has a situational advantage rule for each kind of check it names', () => {
		expect(rulesOfType(background.system.rules, 'situationalRollMode')).toEqual(rules);
	});
});
