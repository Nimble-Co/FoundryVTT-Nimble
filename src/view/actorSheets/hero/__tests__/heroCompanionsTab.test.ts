import { describe, expect, it } from 'vitest';
import type { CompanionLike } from '#utils/companions/companionLike.js';
import type { SummonDefinition } from '#utils/summons/summonRules.js';
import { blankHero, heroContext } from '../../../../../tests/fixtures/actorSheets/heroFixtures.ts';
import { heroCompanionsTab } from '../heroCompanionsTab.ts';
import type { HeroActorLike } from '../heroSource.ts';

const companion = (overrides: Partial<CompanionLike> = {}): CompanionLike => ({
	uuid: 'Actor.grace',
	id: 'grace00000000001',
	name: 'Grace, Lightbearer',
	img: 'icons/svg/angel.svg',
	kind: 'adventuringCompanion',
	level: '3',
	hp: { value: 18, max: 18 },
	wounds: { value: 0, max: 5 },
	missing: false,
	onScene: false,
	...overrides,
});

const summon = (overrides: Partial<SummonDefinition> = {}): SummonDefinition => ({
	identifier: 'summon-shadow',
	source: 'Summon Shadow',
	creatureUuid: 'Actor.shadowMinion',
	resolvedMax: 3,
	rules: {
		presence: 'token',
		controlInCombat: 'summoner',
		controlOutOfCombat: null,
		turnTiming: 'summonerTurn',
		commandCost: 1,
		commandsPerTurn: 1,
		actionsPerTurn: null,
		disposition: 'friendly',
		onSceneChange: null,
		whenUncommanded: null,
		maxActive: 'min(@int, @level)',
		atCap: 'block',
		endConditions: [],
	},
	...overrides,
});

const heroWith = (overrides: Partial<HeroActorLike>): HeroActorLike => {
	const hero = blankHero();
	return { ...hero, ...overrides };
};

const groupIds = (actor: HeroActorLike) =>
	heroCompanionsTab(actor, heroContext()).groups.map((group) => group.id);

const groupOf = (actor: HeroActorLike, id: string) =>
	heroCompanionsTab(actor, heroContext()).groups.find((group) => group.id === id);

describe('heroCompanionsTab', () => {
	it('says so when the hero has no companions and nothing to summon', () => {
		expect(heroCompanionsTab(blankHero(), heroContext()).empty).toBeTruthy();
		expect(groupIds(blankHero())).toEqual([]);
	});

	it('separates what the party owns from what the hero owns', () => {
		const hero = heroWith({
			companions: [
				companion(),
				companion({ uuid: 'Actor.pip', name: 'Pip', kind: 'pet' }),
				companion({ uuid: 'Actor.stabs', name: 'Stabs', kind: 'sidekick' }),
			],
		});

		expect(groupIds(hero)).toEqual(['partyCompanions', 'petsAndSidekicks']);
		expect(groupOf(hero, 'partyCompanions')?.rows.map((row) => row.name)).toEqual([
			'Grace, Lightbearer',
		]);
		expect(groupOf(hero, 'petsAndSidekicks')?.rows.map((row) => row.name)).toEqual([
			'Pip',
			'Stabs',
		]);
	});

	it('lists a summon the hero could make before anyone has made it', () => {
		const hero = heroWith({
			system: { ...blankHero().system, summons: [summon()] },
		});

		const rows = groupOf(hero, 'availableToSummon')?.rows ?? [];
		expect(rows).toHaveLength(1);
		expect(rows[0].name).toBe('Summon Shadow');
	});

	it('marks the rules a summoning feature does not state, so the table can see them', () => {
		const hero = heroWith({
			system: { ...blankHero().system, summons: [summon()] },
		});

		const facts = groupOf(hero, 'availableToSummon')?.rows[0].facts ?? [];
		const asking = facts.filter((fact) => fact.asksGm).length;

		expect(asking).toBeGreaterThan(0);
	});

	it('offers Place for a companion that is not out and Remove for one that is', () => {
		const away = heroWith({ companions: [companion({ onScene: false })] });
		const out = heroWith({ companions: [companion({ onScene: true })] });

		const idsOf = (actor: HeroActorLike) =>
			groupOf(actor, 'partyCompanions')?.rows[0].actions.map((action) => action.id);

		expect(idsOf(away)).toEqual(['open', 'place', 'unlink']);
		expect(idsOf(out)).toEqual(['open', 'remove', 'unlink']);
	});

	it('still offers to unlink a companion whose actor is gone', () => {
		const hero = heroWith({
			companions: [companion({ missing: true, kind: null, hp: null, wounds: null })],
		});

		const row = groupOf(hero, 'petsAndSidekicks')?.rows[0];
		expect(row?.actions.map((action) => action.id)).toEqual(['unlink']);
	});

	it('unlinking names the companion and never the hero, so the world actor is untouched', () => {
		const hero = heroWith({ companions: [companion()] });
		const unlink = groupOf(hero, 'partyCompanions')?.rows[0].actions.at(-1);

		expect(unlink?.intent).toEqual({ kind: 'unlinkCompanion', uuid: 'Actor.grace' });
	});
});
