import { describe, expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import { ACTIVE_SUMMONS_FLAG, type ActiveSummon } from '../activeSummons.js';
import { missingSummonOf, SUMMON_NEEDS_PATH, type SummonNeed } from '../summonNeeds.js';
import type { SummonDefinition } from '../summonRules.js';

const cast = (overrides: Partial<ActiveSummon> = {}): ActiveSummon => ({
	id: 'cast1',
	summonIdentifier: 'lifebinding-spirit',
	sourceUuid: 'Item.lifebindingSpirit',
	sourceName: 'Lifebinding Spirit',
	creatureUuid: 'Actor.spirit',
	presence: 'anchored',
	count: 1,
	sceneId: 'scene1',
	tokenIds: ['token1'],
	lifetimeEffectId: null,
	castAt: 100,
	...overrides,
});

const definition = (overrides: Partial<SummonDefinition> = {}) =>
	({
		identifier: 'lifebinding-spirit',
		source: 'Lifebinding Spirit',
		sourceId: 'spell-item',
		sourceImg: '',
		creatureUuid: 'Actor.spirit',
		resolvedMax: null,
		...overrides,
	}) as SummonDefinition;

interface ActorStub {
	needs?: SummonNeed[];
	summons?: SummonDefinition[];
	active?: ActiveSummon[];
}

const actorWith = ({ needs = [], summons = [], active = [] }: ActorStub = {}) => ({
	system: { [SUMMON_NEEDS_PATH]: needs, summons },
	getFlag: (scope: string, key: string) =>
		scope === SYSTEM_ID && key === ACTIVE_SUMMONS_FLAG ? active : undefined,
});

const need: SummonNeed = { itemId: 'feature-item', summonIdentifier: 'lifebinding-spirit' };

describe('missingSummonOf', () => {
	it('reports nothing for an item that needs no summon', () => {
		expect(missingSummonOf(actorWith(), 'feature-item')).toBeNull();
	});

	it('reports nothing while a cast of that summon is in play', () => {
		const actor = actorWith({ needs: [need], active: [cast()] });

		expect(missingSummonOf(actor, 'feature-item')).toBeNull();
	});

	it('names the feature that summons it when it is not in play', () => {
		const actor = actorWith({ needs: [need], summons: [definition()] });

		expect(missingSummonOf(actor, 'feature-item')).toEqual({
			summonIdentifier: 'lifebinding-spirit',
			source: 'Lifebinding Spirit',
		});
	});

	it('falls back to the identifier when the creature holds no feature that summons it', () => {
		const actor = actorWith({ needs: [need] });

		expect(missingSummonOf(actor, 'feature-item')?.source).toBe('lifebinding-spirit');
	});

	it('reads only the need of the item asked about', () => {
		const actor = actorWith({ needs: [need], active: [cast()] });

		expect(missingSummonOf(actor, 'other-item')).toBeNull();
	});

	it('still reports the need when another summon is in play', () => {
		const actor = actorWith({
			needs: [need],
			active: [cast({ summonIdentifier: 'summon-shadow' })],
		});

		expect(missingSummonOf(actor, 'feature-item')?.summonIdentifier).toBe('lifebinding-spirit');
	});
});
