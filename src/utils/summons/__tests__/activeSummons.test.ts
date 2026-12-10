import { describe, expect, it } from 'vitest';
import { type ActiveSummon, countOfSummon, decideAtCap, withoutSummon } from '../activeSummons.js';

const cast = (overrides: Partial<ActiveSummon> = {}): ActiveSummon => ({
	id: 'cast1',
	summonIdentifier: 'summon-shadow',
	sourceUuid: 'Item.summonShadow',
	sourceName: 'Summon Shadow',
	creatureUuid: 'Actor.shadowMinion',
	presence: 'token',
	count: 1,
	sceneId: 'scene1',
	tokenIds: ['token1'],
	lifetimeEffectId: null,
	castAt: 100,
	...overrides,
});

/** A cast of N creatures that each took a square. */
const placed = (count: number, overrides: Partial<ActiveSummon> = {}): ActiveSummon =>
	cast({ count, tokenIds: Array.from({ length: count }, (_, i) => `t${i}`), ...overrides });

describe('countOfSummon', () => {
	it('counts creatures in play, not casts', () => {
		const summons = [placed(2, { id: 'a' }), placed(1, { id: 'b' })];

		expect(countOfSummon(summons, 'summon-shadow')).toBe(3);
	});

	it('counts only the summon asked about', () => {
		const summons = [cast(), cast({ id: 'b', summonIdentifier: 'greater-shadow' })];

		expect(countOfSummon(summons, 'summon-shadow')).toBe(1);
	});
});

describe('decideAtCap', () => {
	it('places when the feature states no cap, however many are already out', () => {
		const summons = [placed(5)];

		expect(decideAtCap(summons, 'summon-shadow', 1, null, 'block')).toEqual({
			kind: 'place',
			replace: [],
		});
	});

	it('places while there is room under the cap', () => {
		const summons = [placed(2)];

		expect(decideAtCap(summons, 'summon-shadow', 1, 3, 'block')).toEqual({
			kind: 'place',
			replace: [],
		});
	});

	it('refuses the summon that would go over, when the feature says so', () => {
		// Summon Shadow caps at min(INT, LVL); a third shadow with a cap of 2 is refused.
		const summons = [placed(2)];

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
		const summons = [placed(2, { id: 'old', castAt: 10 }), placed(1, { id: 'new', castAt: 50 })];

		const decision = decideAtCap(summons, 'summon-shadow', 1, 3, 'replaceOldest');

		expect(decision.kind === 'place' && decision.replace.map((entry) => entry.id)).toEqual(['old']);
	});

	it('asks the summoner when the feature leaves the choice to them', () => {
		const summons = [placed(2)];

		const decision = decideAtCap(summons, 'summon-shadow', 1, 2, 'ask');

		expect(decision.kind).toBe('ask');
		expect(decision.kind === 'ask' && decision.overBy).toBe(1);
	});

	it('ignores casts of a different summon when working out the cap', () => {
		const summons = [placed(2), placed(2, { id: 'other', summonIdentifier: 'greater-shadow' })];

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

describe('summons that take no square', () => {
	it('counts an anchored companion against the cap even with no token', () => {
		// The Shepherd's spirit rides its summoner's token, so it has no token id of its own.
		const spirit = cast({ presence: 'anchored', count: 1, tokenIds: [] });

		expect(countOfSummon([spirit], 'summon-shadow')).toBe(1);
	});

	it('refuses a second anchored companion when the feature allows one', () => {
		const spirit = cast({ presence: 'anchored', count: 1, tokenIds: [] });

		expect(decideAtCap([spirit], 'summon-shadow', 1, 1, 'block')).toEqual({
			kind: 'blocked',
			overBy: 1,
		});
	});

	it('replaces an anchored companion when the feature recasts over it', () => {
		// "It lasts until you cast this spell again" - Lifebinding Spirit.
		const spirit = cast({ id: 'first', presence: 'anchored', count: 1, tokenIds: [] });

		const decision = decideAtCap([spirit], 'summon-shadow', 1, 1, 'replaceOldest');

		expect(decision.kind === 'place' && decision.replace.map((e) => e.id)).toEqual(['first']);
	});
});
