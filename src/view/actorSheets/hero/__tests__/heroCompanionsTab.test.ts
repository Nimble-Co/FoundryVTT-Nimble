import { describe, expect, it } from 'vitest';
import type { CompanionLike } from '#utils/companions/companionLike.js';
import type { ActiveSummonLike } from '#utils/summons/activeSummonLike.js';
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
		maxActive: 'min(@intelligence, @level)',
		atCap: 'block',
		endConditions: [],
	},
	...overrides,
});

const inPlay = (overrides: Partial<ActiveSummonLike> = {}): ActiveSummonLike => ({
	id: 'cast1',
	summonIdentifier: 'summon-shadow',
	sourceName: 'Summon Shadow',
	creatureName: 'Shadow Minion',
	creatureImg: 'icons/svg/shadow.svg',
	count: 3,
	sceneId: 'scene1',
	sceneName: 'Ruins of Vaskal',
	onThisScene: true,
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

describe('heroCompanionsTab in play', () => {
	it('groups a cast on this scene apart from one on another', () => {
		const hero = heroWith({
			activeSummons: [
				inPlay(),
				inPlay({ id: 'cast2', onThisScene: false, sceneName: 'Sunken Barrow' }),
			],
		});

		expect(groupIds(hero)).toEqual(['activeSummons', 'otherScenes']);
	});

	it('counts the creatures of a cast on one row rather than one row each', () => {
		const hero = heroWith({ activeSummons: [inPlay({ count: 3 })] });

		const rows = groupOf(hero, 'activeSummons')?.rows ?? [];
		expect(rows).toHaveLength(1);
		expect(rows[0].count).toBe(3);
	});

	it('keeps two casts of the same summon as two rows', () => {
		const hero = heroWith({
			activeSummons: [inPlay({ id: 'a' }), inPlay({ id: 'b' })],
		});

		expect(groupOf(hero, 'activeSummons')?.rows).toHaveLength(2);
	});

	it('drops a cast whose creatures have all left', () => {
		const hero = heroWith({ activeSummons: [inPlay({ count: 0 })] });

		expect(groupIds(hero)).toEqual([]);
	});

	it('offers to select the tokens of a cast and to dismiss it', () => {
		const hero = heroWith({ activeSummons: [inPlay()] });

		const actions = groupOf(hero, 'activeSummons')?.rows[0].actions ?? [];
		expect(actions.map((action) => action.id)).toEqual(['select', 'dismiss']);
		expect(actions[1].intent).toEqual({ kind: 'dismissSummon', summonId: 'cast1' });
	});
});
