import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { CompanionLike } from '#utils/companions/companionLike.js';
import type { ActiveSummonLike } from '#utils/summons/activeSummonLike.js';
import resolveActiveSummons from '#utils/summons/resolveActiveSummons.js';
import type { SummonDefinition } from '#utils/summons/summonRules.js';
import {
	blankHero,
	featureItem,
	heroContext,
	heroTurn,
	itemState,
	shepherd,
} from '../../../../../tests/fixtures/actorSheets/heroFixtures.ts';
import { moment } from '../../../../../tests/fixtures/lastsUntil.ts';
import { heroActionsTab } from '../heroActionsTab.ts';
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
	sourceId: 'shadow-spell',
	sourceImg: 'icons/shadow.webp',
	creatureUuid: 'Actor.shadowMinion',
	resolvedMax: 3,
	rules: {
		presence: 'token',
		broughtIn: null,
		statedEnd: '',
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
	presence: 'token',
	hasTokens: true,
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
	it('keeps the placed summon’s expandable ability when the hero cannot use it personally', () => {
		const item = {
			uuid: 'Item.stomp',
			name: "Stompy's Stomp",
			img: 'giant.webp',
			system: { description: '<p>Move 6 spaces.</p>' },
		};
		const rule = {
			type: 'offerToNearby',
			item,
			replaces: 'attack',
			checkSkill: 'influence',
			resolvedCheckDc: () => 10,
			resolvedRange: () => 6,
			whoMayUse: 'any',
			usesPerCreature: 1,
		};
		const token = { id: 'giant', name: 'Stompy', actor: { rules: [rule] } };
		const tokens = new Map([[token.id, token]]);
		const scene = { id: 'scene1', tokens };
		const cast = {
			id: 'cast1',
			summonIdentifier: 'giant',
			sceneId: scene.id,
			tokenIds: [token.id],
			count: 1,
		};
		vi.stubGlobal('canvas', { scene });
		vi.stubGlobal('game', { scenes: new Map([[scene.id, scene]]), user: { isGM: false } });
		try {
			const summons = () => resolveActiveSummons({ getFlag: () => [cast] });
			const hero = heroWith({ activeSummons: summons() });
			const actions = () => groupOf(hero, 'activeSummons')?.rows[0].abilities;
			const ability = hero.activeSummons[0].nearbyAbilities![0];
			hero.nearbyOffers = [{ ...ability, usesLeft: 1 }];
			expect(actions()).toMatchObject([
				{
					name: "Stompy's Stomp",
					img: 'giant.webp',
					description: 'Move 6 spaces.',
					use: { kind: 'act', intent: { kind: 'useNearbyOffer', offerId: 'giant:Item-stomp' } },
				},
			]);
			hero.nearbyOffers = [{ ...ability, offerId: 'other:Item-stomp', usesLeft: 1 }];
			expect(actions()).toMatchObject([
				{ use: { intent: { kind: 'chooseOfferUser', offerId: 'giant:Item-stomp' } } },
			]);
			hero.nearbyOffers = [];
			expect(actions()).toMatchObject([
				{
					description: 'Move 6 spaces.',
					use: {
						kind: 'act',
						intent: { kind: 'chooseOfferUser', itemUuid: item.uuid, offerId: 'giant:Item-stomp' },
					},
				},
			]);
			// A placed creature can have a blank item description. Its rules still describe the action.
			const giant = JSON.parse(readFileSync('packs/monsters/core/summons/stompy.json', 'utf8'));
			const stomp = giant.items.find((entry: { name: string }) => entry.name === "Stompy's Stomp");
			Object.assign(item.system, stomp.system, { description: '' });
			Object.assign(rule, stomp.system.rules[0]);
			hero.activeSummons = summons();
			const [expanded] = actions()!;
			expect(expanded.summary).toContain('checkVsDC');
			expect(expanded.description).toContain('Everyone in Stompy’s path');
			expect(expanded.facts).toEqual([
				['NIMBLE.ui.heroicActions.assess.success', expect.stringContaining('6 spaces')],
				['NIMBLE.ui.heroicActions.assess.failure', expect.stringContaining('YOU NOT FRIEND!')],
				['NIMBLE.actorSheet.shared.facts.damage', expect.stringContaining('bludgeoning')],
				['NIMBLE.actorSheet.shared.facts.range', expect.stringContaining('nearbyRange')],
				['NIMBLE.actorSheet.shared.facts.uses', expect.stringContaining('nearbyOnce')],
			]);
			expect(expanded.facts[2][1]).toContain('nearbyLevel');
			expect(expanded.facts[2][1]).toContain('influence');
			expect(JSON.stringify(expanded.facts)).not.toMatch(/[{]actor[}]|@summonerLevel|@checkTotal/);
			tokens.clear();
			hero.activeSummons = summons();
			expect(actions()).toBeUndefined();
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('omits the mana cost when the cast spent a different resource', () => {
		const hero = heroWith({ activeSummons: [inPlay({ manaSpent: 0 })] });
		expect(groupOf(hero, 'activeSummons')?.rows[0].subtitle).toContain(
			'NIMBLE.actorSheet.hero.companions.summonedBy',
		);
	});
	it('offers placement and dismissal before a token exists', () => {
		const hero = heroWith({
			activeSummons: [inPlay({ pendingCount: 1, count: 0, hasTokens: false })],
		});
		expect(groupIds(hero)).toEqual(['pendingSummons']);
		expect(groupOf(hero, 'pendingSummons')?.rows[0].actions.map((action) => action.intent)).toEqual(
			[
				{ kind: 'placePendingSummon', summonId: 'cast1' },
				{ kind: 'dismissSummon', summonId: 'cast1', name: 'Shadow Minion' },
			],
		);
	});

	it('identifies the target of a pending summon on a maximum roll', () => {
		const hero = heroWith({
			activeSummons: [
				inPlay({
					pendingCount: 1,
					count: 0,
					hasTokens: false,
					placementRange: 1,
					adjacentTarget: 'Rusk',
				}),
			],
		});
		expect(groupOf(hero, 'pendingSummons')?.rows[0].subtitle).toContain('Rusk');
	});

	it('keeps the hero’s image on an anchored summon before, during and after a cast', () => {
		const spirit = summon({
			identifier: 'spirit',
			rules: { ...summon().rules, presence: 'anchored' },
		});
		const hero = heroWith({
			system: { ...blankHero().system, summons: [spirit] },
			flags: { summonImages: { 'id-spirit': 'icons/owl.webp' } },
		});
		const context = heroContext({ canEditSummonImage: true });
		const row = () => heroCompanionsTab(hero, context).groups[0].rows[0];
		const expected = {
			img: 'icons/owl.webp',
			editImage: {
				intent: { kind: 'editSummonImage', identifier: 'spirit', current: 'icons/owl.webp' },
			},
		};
		expect(row()).toMatchObject(expected);
		hero.activeSummons = [
			inPlay({ presence: 'anchored', summonIdentifier: 'spirit', hasTokens: false, count: 1 }),
		];
		expect(row()).toMatchObject(expected);
		expect(groupOf(hero, 'activeSummons')?.rows[0].editImage).toBeUndefined();
		hero.activeSummons = [];
		expect(row()).toMatchObject(expected);
	});

	it('leaves token summons with their own creature art', () => {
		const hero = heroWith({ activeSummons: [inPlay()] });
		const row = heroCompanionsTab(hero, heroContext({ canEditSummonImage: true })).groups[0]
			.rows[0];
		expect(row.img).toBe(inPlay().creatureImg);
		expect(row.editImage).toBeUndefined();
	});

	it('says so when the hero has no companions and nothing to summon', () => {
		expect(heroCompanionsTab(blankHero(), heroContext()).empty).toBeTruthy();
		expect(groupIds(blankHero())).toEqual([]);
	});

	it('offers the abilities linked to the selected cast alongside Dismiss', () => {
		const hero = shepherd(true);
		hero.activeSummons.push({ ...hero.activeSummons[0], id: 'cast2' });
		hero.items.push(featureItem('glow', 'Glow', { cost: { type: 'action' } }));
		hero.system.summonNeeds!.push({ itemId: 'glow', summonIdentifier: 'lifebinding-spirit' });
		const rows = groupOf(hero, 'activeSummons')!.rows;
		expect(rows[1].actions.map((action) => action.id)).toEqual(['dismiss']);
		expect(rows[1].abilities).toMatchObject([
			{
				id: 'cast2:spiritHeal',
				use: {
					kind: 'act',
					intent: { kind: 'useSummonAbility', itemId: 'spiritHeal', summonId: 'cast2' },
				},
				edit: { kind: 'openItem', itemId: 'spiritHeal' },
			},
			{
				id: 'cast2:glow',
				use: {
					kind: 'act',
					intent: { kind: 'useSummonAbility', itemId: 'glow', summonId: 'cast2' },
				},
				edit: { kind: 'openItem', itemId: 'glow' },
			},
		]);
		expect(rows[0].abilities?.[0].id).toBe('cast1:spiritHeal');
		expect(rows[0].abilities?.[0].remove).toBeUndefined();

		hero.activeSummons = [];
		expect(groupOf(hero, 'activeSummons')).toBeUndefined();
		expect(groupOf(hero, 'availableToSummon')!.rows[0].actions.map((action) => action.id)).toEqual([
			'summon',
		]);
	});

	it('lists each dismissal condition and shows the cast meter once above the ability', () => {
		const hero = shepherd(true);
		const cast = hero.activeSummons[0];
		cast.usePools = [
			{ identifier: 'life', unit: 'heal', dismissWhenEmpty: true, remaining: 1, max: 2 },
		];
		cast.endConditions = [
			moment({ kind: 'event', event: 'useAgain' }),
			moment({ kind: 'event', event: 'safeRest' }),
		];
		hero.items[1].system.activation = {
			chooseOne: true,
			cost: { type: 'action' },
			effects: [
				{ type: 'damage' },
				{ type: 'healing', usePool: { source: 'summon', identifier: 'life' } },
			],
		};
		const row = groupOf(hero, 'activeSummons')!.rows[0];
		expect(row.duration).toContain('NIMBLE.summons.ends.heal');
		expect(row.duration).toContain('NIMBLE.summons.ends.recast');
		expect(row.duration).toContain('NIMBLE.summons.ends.safeRest');
		expect(row.usePools).toEqual(cast.usePools);
		expect(row.abilities?.[0].usePools).toBeUndefined();
		expect(row.abilities?.[0].name).toBe('NIMBLE.summons.heals.action');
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

	it('keeps copies of the same summon distinct and activates the chosen item', () => {
		const hero = heroWith({
			system: {
				...blankHero().system,
				summons: [summon({ sourceId: 'first' }), summon({ sourceId: 'second' })],
			},
		});
		const rows = groupOf(hero, 'availableToSummon')?.rows ?? [];
		expect(new Set(rows.map((row) => row.id)).size).toBe(2);
		expect(rows.map((row) => row.actions[0].intent)).toEqual([
			{ kind: 'activate', itemId: 'first' },
			{ kind: 'activate', itemId: 'second' },
		]);
	});

	it('lists a summon the hero could make before anyone has made it', () => {
		const hero = heroWith({
			system: { ...blankHero().system, summons: [summon()] },
		});

		const rows = groupOf(hero, 'availableToSummon')?.rows ?? [];
		expect(rows).toHaveLength(1);
		expect(rows[0].name).toBe('Summon Shadow');
		expect(rows[0].img).toBe('icons/shadow.webp');
		expect(rows[0].actions[0]).toMatchObject({
			id: 'summon',
			intent: { kind: 'activate', itemId: 'shadow-spell' },
		});
	});

	it.each(['optional', 'none', 'token'] as const)(
		'returns a spent %s friend to the list on dismissal',
		(presence) => {
			const friend = summon({
				source: 'Friend',
				sourceId: 'friend',
				identifier: 'friend',
				resolvedMax: null,
			});
			friend.rules.presence = presence;
			const hero = heroWith({
				system: { ...blankHero().system, summons: [friend] },
				activeSummons: [inPlay({ summonIdentifier: 'friend', count: 1 })],
			});
			const context = heroContext({
				itemState: {
					friend: itemState({
						gate: {
							code: 'insufficientCharges',
							poolMax: 1,
							poolLabel: 'Friend',
							per: 'safeRest',
							canRepeatSummon: true,
						},
					}),
				},
			});
			const available = () =>
				heroCompanionsTab(hero, context).groups.find((group) => group.id === 'availableToSummon')
					?.rows[0];
			expect(available()).toBeUndefined();
			hero.activeSummons = [];
			expect(available()?.subtitle).toContain('summonSpent');
			expect(available()?.actions[0].intent).toEqual({ kind: 'repeatSummon', itemId: 'friend' });
			context.itemState.friend.gate = null;
			expect(available()?.actions[0].intent.kind).toBe(
				presence === 'token' ? 'activate' : 'beginSummon',
			);
		},
	);

	it('omits a spent summon until its source can be used again', () => {
		const hero = heroWith({ system: { ...blankHero().system, summons: [summon()] } });
		const context = heroContext({
			itemState: {
				'shadow-spell': itemState({
					gate: { code: 'insufficientCharges', poolLabel: 'Call', poolMax: 1, per: null },
				}),
			},
		});
		expect(heroCompanionsTab(hero, context).groups).toEqual([]);
		context.itemState['shadow-spell'].gate = null;
		expect(heroCompanionsTab(hero, context).groups[0].id).toBe('availableToSummon');
	});

	it('reserves capacity for pending tokens without counting them twice after placement', () => {
		const hero = heroWith({
			system: { ...blankHero().system, summons: [summon()] },
			activeSummons: [
				inPlay({ count: 2 }),
				inPlay({ id: 'pending', count: 0, pendingCount: 1, hasTokens: false }),
			],
		});
		expect(groupOf(hero, 'availableToSummon')).toBeUndefined();
		hero.activeSummons[1] = inPlay({ id: 'pending', count: 1 });
		expect(groupOf(hero, 'availableToSummon')).toBeUndefined();
	});

	it('says how many more a capped summon may call while some are out', () => {
		const hero = heroWith({
			system: { ...blankHero().system, summons: [summon()] },
			activeSummons: [inPlay({ count: 2 })],
		});

		const rows = groupOf(hero, 'availableToSummon')?.rows ?? [];
		expect(rows).toHaveLength(1);
		expect(rows[0].subtitle).toContain('NIMBLE.summons.left {"left":"1","max":"3"}');
	});

	it('takes a summon at its cap off the list until a cast ends', () => {
		const spirit = summon({
			identifier: 'lifebinding-spirit',
			source: 'Lifebinding Spirit',
			resolvedMax: 1,
		});
		const hero = heroWith({
			system: { ...blankHero().system, summons: [spirit, summon()] },
			activeSummons: [
				inPlay({
					id: 'spirit',
					summonIdentifier: 'lifebinding-spirit',
					count: 1,
					onThisScene: false,
				}),
			],
		});

		const rows = groupOf(hero, 'availableToSummon')?.rows ?? [];
		expect(rows.map((row) => row.name)).toEqual(['Summon Shadow']);
	});

	it('keeps the creature count separate from the healing meter and shows the original cost', () => {
		const hero = heroWith({
			activeSummons: [
				inPlay({
					count: 1,
					presence: 'anchored',
					hasTokens: false,
					manaSpent: 2,
					usePools: [
						{ identifier: 'heals', unit: 'heal', dismissWhenEmpty: true, remaining: 2, max: 3 },
					],
				}),
			],
		});
		const row = groupOf(hero, 'activeSummons')?.rows[0];
		expect(row).toMatchObject({
			count: 1,
			usePools: [
				{ identifier: 'heals', unit: 'heal', dismissWhenEmpty: true, remaining: 2, max: 3 },
			],
			subtitle: 'NIMBLE.summons.heals.cost {"mana":"2"}',
			duration: 'NIMBLE.summons.ends.after {"events":"NIMBLE.summons.ends.heal"}',
		});
		expect(row?.actions.map((action) => action.id)).toEqual(['dismiss']);
	});

	it('shows the answers a summoning feature states and leaves the rest off the row', () => {
		const hero = heroWith({
			system: { ...blankHero().system, summons: [summon()] },
		});

		const facts = groupOf(hero, 'availableToSummon')?.rows[0].facts ?? [];

		expect(facts.some((fact) => fact.asksGm)).toBe(false);
		expect(facts.map((fact) => fact.value)).toContain('Its own token');
		expect(facts.map((fact) => fact.value)).toContain('1');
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
	it('lists a cast on this scene and leaves one on another scene off the tab', () => {
		const hero = heroWith({
			activeSummons: [
				inPlay(),
				inPlay({ id: 'cast2', onThisScene: false, sceneName: 'Sunken Barrow' }),
			],
		});

		expect(groupIds(hero)).toEqual(['activeSummons']);
		expect(groupOf(hero, 'activeSummons')?.rows.map((row) => row.id)).toEqual(['cast1']);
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

		const rows = groupOf(hero, 'activeSummons')!.rows;
		expect(rows).toHaveLength(2);
		expect(rows[0].groupHeader).toMatchObject({
			count: 6,
			select: { intent: { kind: 'selectSummonTokens', summonId: ['a', 'b'] } },
		});
		expect(rows[1].groupHeader).toBeUndefined();
		expect(rows[1].actions[0].intent).toEqual({ kind: 'selectSummonTokens', summonId: 'b' });
	});

	it('drops a cast whose creatures have all left', () => {
		const hero = heroWith({ activeSummons: [inPlay({ count: 0 })] });

		expect(groupIds(hero)).toEqual([]);
	});

	it('summons a friend that is not placed from the row', () => {
		const friend = summon({
			identifier: 'gran-gran',
			source: 'Gran Gran',
			sourceId: 'gran-gran',
			sourceImg: 'icons/donut.webp',
			creatureUuid: '',
			resolvedMax: null,
			rules: {
				...summon().rules,
				presence: 'none',
				broughtIn: 'rest',
				statedEnd: '',
				endConditions: [
					{
						kind: 'time',
						value: 1,
						units: 'hours',
					} as SummonDefinition['rules']['endConditions'][0],
				],
			},
		});
		const hero = heroWith({ system: { ...blankHero().system, summons: [friend] } });
		const row = groupOf(hero, 'availableToSummon')?.rows[0];

		expect(row?.actions[0].intent).toEqual({ kind: 'beginSummon', itemId: 'gran-gran' });
		expect(row?.subtitle).toContain('NIMBLE.rules.summon.broughtIn.rest');
		expect(row?.subtitle).toContain('NIMBLE.lastsUntilText.units.hours.one');
	});

	it('asks for a beast size until one is on the sheet', () => {
		const beast = summon({
			identifier: 'beast-companion',
			source: 'Beastmaster',
			sourceId: 'beast',
			resolvedMax: null,
			rules: { ...summon().rules, presence: 'abstracted', broughtIn: 'permanent' },
		});
		const feature = {
			id: 'beast',
			uuid: 'Item.beast',
			name: 'Beastmaster',
			img: '',
			type: 'feature',
			system: {
				levelUpOptions: [
					{
						id: 'small',
						label: 'Small companion',
						rules: [{ type: 'grantItem', uuid: 'Item.small' }],
					},
					{
						id: 'small-swap',
						label: 'Small companion, and swap',
						releases: { group: 'thrill-of-the-hunt', count: 2 },
						rules: [{ type: 'grantItem', uuid: 'Item.small' }],
					},
				],
			},
			rules: [],
		};
		const choosing = heroWith({
			system: { ...blankHero().system, summons: [beast] },
			items: [feature],
		});
		const chosen = heroWith({
			system: { ...blankHero().system, summons: [beast] },
			items: [feature, { ...feature, id: 'keen', compendiumSource: 'Item.small' }],
		});

		expect(groupOf(choosing, 'availableToSummon')).toBeUndefined();
		expect(groupOf(choosing, 'available')?.rows[0].actions[0].intent).toEqual({
			kind: 'chooseBeastSize',
			itemId: 'beast',
		});
		const row = groupOf(chosen, 'available')?.rows[0];
		expect(row?.actions).toEqual([]);
		expect(row?.name).toBe('Small companion');
	});

	it.each([
		['small', 'Small companion', 'small-keen-eyes'],
		['medium', 'Medium companion', 'medium-ferocious'],
		['large', 'Large companion', 'large-alpha-protector'],
	])('shows only the owned %s companion abilities on both tabs', (size, label, base) => {
		const pack = (file: string) => {
			const data = JSON.parse(
				readFileSync(
					`packs/classFeatures/core/hunter/hunter-subclasses/beastmaster/${file}.json`,
					'utf8',
				),
			);
			return {
				...featureItem(file, data.name),
				system: data.system,
				compendiumSource: `Compendium.nimble.nimble-class-features.Item.${data._id}`,
				rules: data.system.rules.map((rule: { type: string; id: string }) => ({
					type: rule.type,
					id: rule.id,
					active: true,
					fields: rule,
				})),
			};
		};
		const source = pack('beastmaster');
		const beast = summon({
			source: source.name,
			sourceId: source.id,
			identifier: 'beast-companion',
			resolvedMax: Number(source.system.rules[0].maxActive),
			rules: source.system.rules[0],
		});
		const hero = heroWith({
			system: { ...blankHero().system, summons: [beast, summon()] },
			items: [source, pack(base)],
		});
		const throat = pack(`${size}-go-for-the-throat`);
		const protect = pack(`${size}-protect-me`);
		expect(groupOf(hero, 'available')?.rows[0].abilities?.map((row) => row.id)).toEqual([base]);
		expect(groupOf(hero, 'availableToSummon')?.rows.map((row) => row.name)).toEqual([
			'Summon Shadow',
		]);
		expect(groupOf(hero, 'available')?.rows[0].actions).toEqual([]);
		hero.items.push(protect);
		const row = groupOf(hero, 'available')?.rows[0];
		expect(row?.abilities?.map((item) => item.id)).toEqual([base, protect.id]);
		expect(row?.img).toMatch(/^icons\/creatures\//);
		source.system.companionName = 'Moss';
		source.system.companionKind = 'Lynx';
		hero.items.push(throat);
		const shortfalls = [
			{ poolId: 'shared', label: 'Thrill of the Hunt', required: 1, available: 0 },
		];
		const low = heroContext();
		low.itemState[throat.id] = {
			actionCost: 0,
			active: false,
			diceConsumers: [],
			pools: [
				{
					id: 'attack',
					label: 'Go for the Throat!',
					max: 1,
					current: 1,
					need: 1,
					per: 'encounter',
				},
				{
					id: 'shared',
					label: 'Thrill of the Hunt',
					sharedCost: size === 'large' ? 2 : 1,
					hideMax: true,
					max: 10,
					current: 0,
					need: 1,
					per: null,
				},
			],
			gate: {
				code: 'insufficientCharges',
				poolLabel: 'Thrill of the Hunt',
				poolMax: 10,
				per: null,
				shortfalls,
			},
		};
		const attack = heroActionsTab(hero, low)
			.turnGroups.flatMap((group) => group.rows)
			.find((entry) => entry.id === throat.id);
		expect(attack?.cost.uses).toMatchObject([
			{ left: 1, max: 1 },
			{ left: 0, label: 'Thrill of the Hunt' },
		]);
		expect(attack?.state).toBeUndefined();
		expect(attack?.summary).toContain(size === 'large' ? 'manyChargeCost' : 'oneChargeCost');
		expect(attack?.summary).toContain('Thrill of the Hunt');
		expect(attack?.use).toMatchObject({
			kind: 'ask',
			ask: { intent: { kind: 'confirmCompanionUse', shortfalls } },
		});
		expect(
			heroCompanionsTab(hero, low)
				.groups.find((group) => group.id === 'available')
				?.rows[0].abilities?.find((entry) => entry.id === throat.id)?.use,
		).toEqual(attack?.use);

		for (const combat of [null, heroTurn()]) {
			const context = heroContext({ combat });
			const card = heroCompanionsTab(hero, context).groups.find(
				(group) => group.id === 'available',
			)!.rows[0];
			expect(card.name).toBe('Moss');
			expect(card.subtitle).toContain(label);
			expect(card.subtitle).toContain('Lynx');
			expect(card.actions).toEqual([]);
			const actions = heroActionsTab(hero, context).turnGroups.flatMap((group) => group.rows);
			expect(card.abilities?.map((row) => row.id)).toEqual([base, throat.id, protect.id]);
			expect(card.abilities?.map((ability) => ability.name)).toEqual([
				pack(base).name.split(' - ')[1],
				'Go for the Throat!',
				'Protect Me!',
			]);
			for (const ability of card.abilities!) {
				expect(ability.description).toBeTruthy();
				if (ability.id === protect.id) {
					expect(ability.use).toBeNull();
					expect(actions.some((entry) => entry.id === protect.id)).toBe(false);
					const defend = heroActionsTab(hero, context)
						.reactionGroups.flatMap((group) => group.rows)
						.find((entry) => entry.id === 'heroic-defend');
					expect(
						defend?.facts.some(
							([name, text]) => name === 'Protect Me!' && text === ability.description,
						),
					).toBe(size !== 'large');
					continue;
				}
				expect(actions.filter((row) => row.id === ability.id)).toMatchObject([
					{ name: ability.name, use: ability.use },
				]);
				if (ability.id === throat.id || ability.id === 'small-keen-eyes') {
					expect(ability.use).toMatchObject({
						kind: 'act',
						intent: { kind: 'activate', itemId: ability.id },
					});
				} else expect(ability.use).toBeNull();
			}
		}
	});

	it('offers Place when the player may put a summon down', () => {
		const hero = heroWith({
			activeSummons: [
				inPlay({ id: 'linos', presence: 'optional', hasTokens: false, creatureName: 'Linos' }),
				inPlay({ id: 'gran', presence: 'none', hasTokens: false, creatureName: 'Gran Gran' }),
			],
		});
		const rows = groupOf(hero, 'activeSummons')?.rows ?? [];

		expect(rows[0].actions.map((action) => action.id)).toEqual(['place', 'dismiss']);
		expect(rows[0].actions[0].intent).toEqual({ kind: 'placeSummon', summonId: 'linos' });
		expect(rows[1].actions.map((action) => action.id)).toEqual(['dismiss']);
	});

	it('offers to select the tokens of a cast and to dismiss it', () => {
		const hero = heroWith({ activeSummons: [inPlay()] });

		const actions = groupOf(hero, 'activeSummons')?.rows[0].actions ?? [];
		expect(actions.map((action) => action.id)).toEqual(['select', 'dismiss']);
		expect(actions[1].intent).toEqual({
			kind: 'dismissSummon',
			summonId: 'cast1',
			name: 'Shadow Minion',
		});
	});
});
