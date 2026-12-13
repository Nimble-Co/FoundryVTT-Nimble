import { describe, expect, it } from 'vitest';
import { packRuleFailures, readItem, rulesOfType } from '../../../../tests/fixtures/packContent.js';

const BACKGROUNDS = 'packs/backgrounds/core';

describe.each([
	['ear-to-the-ground', 'Gossip, recent events', ['all']],
	['history-buff', 'Over 100 years ago', ['lore']],
	['taste-for-the-finer-things', 'With the upper class', ['influence']],
	['tradesmanartisan', 'Related to your profession', ['all']],
])('%s', (file, label, skills) => {
	const background = readItem(`${BACKGROUNDS}/${file}.json`);

	it('ships valid rules', async () => {
		expect(await packRuleFailures(background)).toEqual([]);
	});

	it('offers advantage on its skill checks, for the player to tick', () => {
		expect(rulesOfType(background.system.rules, 'situationalRollMode')).toEqual([
			expect.objectContaining({ label, value: 1, checkType: 'skillCheck', skills }),
		]);
	});
});
