import { describe, expect, it } from 'vitest';
import summonerOfToken from '../summonerOfToken.js';

interface Hero {
	name: string;
	levels: { character: number };
	getFlag(scope: string, key: string): unknown;
}

const cast = (tokenIds: string[]) => [
	{
		id: 'cast',
		summonIdentifier: 'stompy',
		tokenIds,
	},
];

const hero = (name: string, level: number, tokenIds: string[] = []): Hero => ({
	name,
	levels: { character: level },
	getFlag: (_scope, key) => (key === 'activeSummons' ? cast(tokenIds) : undefined),
});

describe('summonerOfToken', () => {
	it('reads the hero whose cast put this token on the board', () => {
		const songweaver = hero('Lyra', 7, ['stompy-token']);
		const enemy = hero('Goblin Boss', 4);
		const stompy = hero('Stompy', 12);

		expect(summonerOfToken('stompy-token', [enemy, stompy, songweaver])).toBe(songweaver);
	});

	it('does not pick a level when two heroes claim the token', () => {
		const first = hero('Lyra', 7, ['stompy-token']);
		const second = hero('Wren', 9, ['stompy-token']);

		expect(summonerOfToken('stompy-token', [first, second])).toBeNull();
	});

	it('finds nobody when the token was not summoned', () => {
		expect(summonerOfToken('loose-token', [hero('Lyra', 7)])).toBeNull();
	});
});
