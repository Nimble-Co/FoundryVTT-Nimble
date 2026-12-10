import { describe, expect, it } from 'vitest';
import { type ActiveSummon, countOfSummon, decideAtCap, withoutSummon } from '../activeSummons.js';

const cast = (overrides: Partial<ActiveSummon> = {}): ActiveSummon => ({
	id: 'cast1',
	summonIdentifier: 'summon-shadow',
	sourceUuid: 'Item.summonShadow',
	sourceName: 'Summon Shadow',
	creatureUuid: 'Actor.shadowMinion',
	sceneId: 'scene1',
	tokenIds: ['token1'],
	castAt: 100,
	...overrides,
});

describe('countOfSummon', () => {
	it('counts creatures in play, not casts', () => {
		const summons = [
			cast({ id: 'a', tokenIds: ['t1', 't2'] }),
			cast({ id: 'b', tokenIds: ['t3'] }),
		];

		expect(countOfSummon(summons, 'summon-shadow')).toBe(3);
	});

	it('counts only the summon asked about', () => {
		const summons = [cast(), cast({ id: 'b', summonIdentifier: 'greater-shadow' })];

		expect(countOfSummon(summons, 'summon-shadow')).toBe(1);
	});
});

describe('decideAtCap', () => {
	it('places when the feature states no cap, however many are already out', () => {
		const summons = [cast({ tokenIds: ['t1', 't2', 't3', 't4', 't5'] })];

		expect(decideAtCap(summons, 'summon-shadow', 1, null, 'block')).toEqual({
			kind: 'place',
			replace: [],
		});
	});

	it('places while there is room under the cap', () => {
		const summons = [cast({ tokenIds: ['t1', 't2'] })];

		expect(decideAtCap(summons, 'summon-shadow', 1, 3, 'block')).toEqual({
			kind: 'place',
			replace: [],
		});
	});

	it('refuses the summon that would go over, when the feature says so', () => {
		// Summon Shadow caps at min(INT, LVL); a third shadow with a cap of 2 is refused.
		const summons = [cast({ tokenIds: ['t1', 't2'] })];

		expect(decideAtCap(summons, 'summon-shadow', 1, 2, 'block')).toEqual({
			kind: 'blocked',
			overBy: 1,
		});
	});

	it('replaces the oldest cast first', () => {
		const summons = [cast({ id: 'old', castAt: 10 }), cast({ id: 'new', castAt: 50 })];

		const decision = decideAtCap(summons, 'summon-shadow', 1, 2, 'replaceOldest');

		expect(decision.kind).toBe('place');
		expect(decision.kind === 'place' && decision.replace.map((entry) => entry.id)).toEqual(['old']);
	});

	it('frees only as many casts as it has to', () => {
		const summons = [
			cast({ id: 'old', castAt: 10, tokenIds: ['t1', 't2'] }),
			cast({ id: 'new', castAt: 50, tokenIds: ['t3'] }),
		];

		const decision = decideAtCap(summons, 'summon-shadow', 1, 3, 'replaceOldest');

		expect(decision.kind === 'place' && decision.replace.map((entry) => entry.id)).toEqual(['old']);
	});

	it('asks the summoner when the feature leaves the choice to them', () => {
		const summons = [cast({ tokenIds: ['t1', 't2'] })];

		const decision = decideAtCap(summons, 'summon-shadow', 1, 2, 'ask');

		expect(decision.kind).toBe('ask');
		expect(decision.kind === 'ask' && decision.overBy).toBe(1);
	});

	it('ignores casts of a different summon when working out the cap', () => {
		const summons = [
			cast({ tokenIds: ['t1', 't2'] }),
			cast({ id: 'other', summonIdentifier: 'greater-shadow', tokenIds: ['t3', 't4'] }),
		];

		expect(decideAtCap(summons, 'summon-shadow', 1, 3, 'block')).toEqual({
			kind: 'place',
			replace: [],
		});
	});
});

describe('withoutSummon', () => {
	it('ends one cast and leaves the rest, so two casts never merge', () => {
		const summons = [cast({ id: 'a' }), cast({ id: 'b' })];

		expect(withoutSummon(summons, 'a').map((entry) => entry.id)).toEqual(['b']);
	});
});
