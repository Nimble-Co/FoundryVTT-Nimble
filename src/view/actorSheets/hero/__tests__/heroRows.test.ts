import { describe, expect, it } from 'vitest';
import type { ActiveSummonLike } from '#utils/summons/activeSummonLike.js';
import type { SummonDefinition } from '#utils/summons/summonRules.js';
import {
	blankHero,
	dicePoolContext,
	dicePoolHero,
	heroContext,
	heroItem,
	heroTurn,
	itemState,
	manaCaster,
	objectItem,
	spellItem,
} from '../../../../../tests/fixtures/actorSheets/heroFixtures.ts';
import { itemRow, rangeWords, rowLine, spendIntent } from '../heroRows.ts';
import type { HeroActorLike } from '../heroSource.ts';

const SHARED = 'NIMBLE.actorSheet.shared';

const item = (hero: HeroActorLike, id: string) => {
	const found = hero.items.find((entry) => entry.id === id);
	if (!found) throw new Error(`no item ${id}`);
	return found;
};

describe('itemRow', () => {
	it('keeps the damage formula and the reach of a weapon on its line', () => {
		const hero = dicePoolHero();
		const view = itemRow(hero, item(hero, 'greataxe'), dicePoolContext());

		expect(view.summary).toBe(
			'2d6+3, NIMBLE.actorSheet.shared.reach {"distance":"1"}, NIMBLE.properties.twoHanded',
		);
		expect(view.drag).toEqual({ kind: 'item', uuid: 'Actor.blankHero00000001.Item.greataxe' });
		expect(view.edit).toEqual({ kind: 'openItem', itemId: 'greataxe' });
	});

	it('puts the first sentence of a feature on its line', () => {
		const hero = dicePoolHero();
		const view = itemRow(hero, item(hero, 'rage'), dicePoolContext());

		expect(view.summary).toBe('Enter a rage.');
		expect(view.description).toBe('Enter a rage.');
	});

	it('puts the facts first, then the first sentence', () => {
		expect(rowLine(['1/Safe Rest'], 'Enter a rage.')).toBe('1/Safe Rest - Enter a rage.');
		expect(rowLine([], '')).toBe('');
	});

	it('shows a spell with its range and damage type in words, and no numbers', () => {
		const hero = manaCaster();
		const view = itemRow(hero, item(hero, 'flameDart'), heroContext());

		expect(view.summary).toBe(
			`${SHARED}.range {"distance":"8"}, ${SHARED}.damageType {"type":"Fire"}`,
		);
		expect(view.use).toMatchObject({
			kind: 'act',
			intent: { kind: 'activate', itemId: 'flameDart' },
		});
		expect(view.facts).toContainEqual([`${SHARED}.facts.damage`, '1d10']);
	});

	it('names the source item of a Granted Spell once, on its line', () => {
		const hero = manaCaster();
		const light = spellItem('light', 'Light', { selected: ['range'] });
		hero.items.push(
			{ ...light, id: 'shield', name: 'Shield of Light', type: 'object', grantedBy: undefined },
			{ ...light, grantedBy: 'shield' },
		);

		const view = itemRow(hero, item(hero, 'light'), heroContext());

		expect(view.summary).toBe(
			`${SHARED}.range {"distance":"8"}, ${SHARED}.grantedBy {"source":"Shield of Light"}`,
		);
		expect(view.facts.flat()).not.toContain('Shield of Light');
	});

	it('a spell that no grant gave names no source', () => {
		const hero = manaCaster();

		expect(itemRow(hero, item(hero, 'flameDart'), heroContext()).summary).not.toContain(
			`${SHARED}.grantedBy`,
		);
	});

	it('reads the action cost from the item when the system gives no item state', () => {
		const hero = manaCaster();

		expect(itemRow(hero, item(hero, 'flameDart'), heroContext()).cost).toMatchObject({
			actions: 1,
		});
	});

	it('says Concentration on the line of a concentration spell', () => {
		const hero = manaCaster();
		hero.items.push(spellItem('wall', 'Wall of Fire', { selected: ['range', 'concentration'] }));

		expect(itemRow(hero, item(hero, 'wall'), heroContext()).summary).toBe(
			`${SHARED}.range {"distance":"8"}, ${SHARED}.concentration`,
		);
	});

	it('starts the line of a spell with its tier when asked', () => {
		const hero = manaCaster();
		const context = heroContext();

		expect(itemRow(hero, item(hero, 'ignite'), context, { withTier: true }).summary).toMatch(
			/^NIMBLE.ui.heroicActions.spellTier {"tier":"1"}, /,
		);
		expect(itemRow(hero, item(hero, 'iceLance'), context, { withTier: true }).summary).toMatch(
			/^NIMBLE.ui.heroicActions.cantrip, /,
		);
	});

	it('gives a tiered spell of a mana caster its mana cost, muted when the mana is short', () => {
		const hero = manaCaster({ system: { resources: { mana: { current: 0 } } } });

		expect(itemRow(hero, item(hero, 'ignite'), heroContext()).cost.pool).toEqual({
			kind: 'mana',
			icon: 'fa-solid fa-droplet',
			amount: 1,
			muted: true,
		});
		expect(itemRow(hero, item(hero, 'flameDart'), heroContext()).cost.pool).toBe(undefined);
	});

	it('gives a Granted Spell the mana its grant sets: none, or that of a fixed tier', () => {
		const hero = manaCaster();
		const ignite = item(hero, 'ignite');
		hero.items.push(
			{ ...ignite, id: 'freeIgnite', grantedBy: 'wand', castMana: 0 },
			{ ...ignite, id: 'tier3Ignite', grantedBy: 'wand', castMana: 3 },
		);

		expect(itemRow(hero, item(hero, 'freeIgnite'), heroContext()).cost.pool).toBe(undefined);
		expect(itemRow(hero, item(hero, 'tier3Ignite'), heroContext()).cost.pool).toMatchObject({
			kind: 'mana',
			amount: 3,
		});
	});

	it('counts the cells of an action cost that this turn cannot pay', () => {
		const hero = dicePoolHero();
		const context = dicePoolContext({ combat: heroTurn({ actions: { current: 0 } }) });

		expect(itemRow(hero, item(hero, 'rage'), context).cost).toMatchObject({
			actions: 1,
			actionsSpent: 1,
		});
	});

	it('shows the description that Foundry enriched, once the sheet has it', () => {
		const hero = dicePoolHero();
		const axe = item(hero, 'greataxe');
		const enriched = '<p>Roll <a class="inline-roll">1d6</a></p>';

		expect(itemRow(hero, axe, dicePoolContext()).descriptionHtml).toBeUndefined();
		expect(
			itemRow(hero, axe, dicePoolContext({ enrichedDescriptions: { greataxe: enriched } }))
				.descriptionHtml,
		).toBe(enriched);
	});

	it('tags the row ACTIVE while the hero has an effect that the item gave, and still uses the item', () => {
		const hero = dicePoolHero();
		const context = dicePoolContext({
			itemState: { rage: itemState({ actionCost: 1, active: true }) },
		});

		expect(itemRow(hero, item(hero, 'rage'), context)).toMatchObject({
			state: 'active',
			tag: `${SHARED}.active`,
			tagOn: true,
			use: { kind: 'act', intent: { kind: 'activate', itemId: 'rage' } },
		});
	});

	it('has no ACTIVE tag while the item gave no effect', () => {
		const hero = dicePoolHero();
		const view = itemRow(hero, item(hero, 'rage'), dicePoolContext());

		expect(view.state).toBeUndefined();
		expect(view.tag).toBeUndefined();
		expect(view.use).toMatchObject({ kind: 'act', intent: { kind: 'activate', itemId: 'rage' } });
	});

	it('keeps the gate of an active item: a use with no charge left is blocked', () => {
		const hero = dicePoolHero();
		const gate = {
			code: 'insufficientCharges' as const,
			poolLabel: 'Charges',
			poolMax: 1,
			per: null,
		};
		const context = dicePoolContext({
			itemState: { rage: itemState({ actionCost: 1, active: true, gate }) },
		});

		expect(itemRow(hero, item(hero, 'rage'), context)).toMatchObject({
			state: 'active',
			use: { kind: 'blocked' },
		});
	});

	describe('pools and the gate', () => {
		const pool = { id: 'p', label: 'Charges', current: 0, max: 1, need: 1, per: 'round' as const };

		it('shows the uses of the item pools, and the numbers that you type in edit mode', () => {
			const hero = dicePoolHero();
			const context = dicePoolContext({ itemState: { rage: itemState({ pools: [pool] }) } });
			const view = itemRow(hero, item(hero, 'rage'), context);

			expect(view.cost.uses).toEqual([{ left: 0, max: 1, per: `${SHARED}.per.round`, need: 1 }]);
			expect(view.fields).toEqual([
				{
					kind: 'uses',
					poolId: 'p',
					label: `${SHARED}.usesOf {"name":"Rage","pool":"Charges"}`,
					value: 0,
					max: 1,
					per: `${SHARED}.per.round`,
				},
			]);
		});

		it('shows the spell limit counter from the charge pool of a spell', () => {
			const hero = manaCaster();
			const limit = { ...pool, label: 'Casts', current: 2, max: 3, per: 'safeRest' as const };
			const context = heroContext({ itemState: { flameDart: itemState({ pools: [limit] }) } });

			expect(itemRow(hero, item(hero, 'flameDart'), context).cost.uses).toEqual([
				{ left: 2, max: 3, per: `${SHARED}.per.safeRest`, need: 1 },
			]);
		});

		it('turns a row off with its reason when the gate blocks: Used this round', () => {
			const hero = dicePoolHero();
			const gate = {
				code: 'insufficientCharges' as const,
				poolLabel: 'Charges',
				poolMax: 1,
				per: 'round' as const,
			};
			const context = dicePoolContext({ itemState: { rage: itemState({ pools: [pool], gate }) } });
			const view = itemRow(hero, item(hero, 'rage'), context);

			const reason = `${SHARED}.reason.usedThis {"per":"${SHARED}.per.round"}`;
			expect(view.state).toBe('out');
			expect(view.use).toEqual({ kind: 'blocked', label: `Rage. ${reason}`, reason });
			expect(view.summary).toBe(reason);
		});

		it('says Used this turn when the 1/turn use of the item is spent', () => {
			const hero = dicePoolHero();
			const gate = { code: 'usedThisTurn' as const, poolLabel: '', poolMax: 0, per: null };
			const context = dicePoolContext({ itemState: { rage: itemState({ gate }) } });

			expect(itemRow(hero, item(hero, 'rage'), context).use).toMatchObject({
				reason: `${SHARED}.reason.usedThis {"per":"${SHARED}.per.turn"}`,
			});
		});

		it('names the pool when there is not enough in it', () => {
			const hero = dicePoolHero();
			const gate = {
				code: 'insufficientCharges' as const,
				poolLabel: 'Charges',
				poolMax: 3,
				per: null,
			};
			const context = dicePoolContext({ itemState: { rage: itemState({ gate }) } });

			expect(itemRow(hero, item(hero, 'rage'), context).use).toMatchObject({
				reason: `${SHARED}.reason.notEnough {"pool":"Charges"}`,
			});
		});
	});

	describe('a feature that waits on a summon', () => {
		const spiritRule: SummonDefinition = {
			identifier: 'lifebinding-spirit',
			source: 'Lifebinding Spirit',
			sourceId: 'spirit',
			sourceImg: '',
			creatureUuid: 'Actor.spirit',
			resolvedMax: 1,
			rules: {
				presence: 'anchored',
				broughtIn: 'action',
				statedEnd: '',
				controlInCombat: 'summoner',
				controlOutOfCombat: null,
				turnTiming: 'summonerTurn',
				commandCost: null,
				commandsPerTurn: null,
				actionsPerTurn: null,
				disposition: 'friendly',
				onSceneChange: null,
				whenUncommanded: null,
				maxActive: '1',
				atCap: 'replaceOldest',
				endConditions: [],
			},
		};

		const inPlay: ActiveSummonLike = {
			id: 'cast1',
			summonIdentifier: 'lifebinding-spirit',
			sourceName: 'Lifebinding Spirit',
			creatureName: 'Lifebinding Spirit',
			creatureImg: '',
			presence: 'anchored',
			hasTokens: false,
			count: 1,
			sceneId: 'scene1',
			sceneName: 'Ruins of Vaskal',
			onThisScene: true,
		};

		const shepherd = (activeSummons: ActiveSummonLike[]) =>
			blankHero({
				system: {
					summons: [spiritRule],
					summonNeeds: [{ itemId: 'spiritHeal', summonIdentifier: 'lifebinding-spirit' }],
				},
				activeSummons,
				items: [heroItem({ id: 'spiritHeal', type: 'feature', name: 'Spirit Heal' })],
			});

		it('is out with the feature that summons it named, and nothing to click', () => {
			const hero = shepherd([]);
			const view = itemRow(hero, item(hero, 'spiritHeal'), heroContext());

			const reason = 'NIMBLE.summons.needs.notInPlay {"source":"Lifebinding Spirit"}';
			expect(view.state).toBe('out');
			expect(view.summary).toBe(reason);
			expect(view.use).toBeNull();
			expect(view.choice).toBeNull();
		});

		it('is usable once the summon is in play', () => {
			const hero = shepherd([inPlay]);
			const view = itemRow(hero, item(hero, 'spiritHeal'), heroContext());

			expect(view.state).toBeUndefined();
			expect(view.use).toEqual({
				kind: 'act',
				label: 'NIMBLE.actorSheet.parts.row.use {"name":"Spirit Heal"}',
				intent: { kind: 'activate', itemId: 'spiritHeal' },
			});
		});
	});

	describe('the dice pool consumer step', () => {
		it('lists the dice of the pool, and a die at its top face is off for a maximize', () => {
			const hero = dicePoolHero();
			const frenzy = itemRow(hero, item(hero, 'bloodFrenzy'), dicePoolContext());

			if (frenzy.choice?.kind !== 'dice') throw new Error('no dice step');
			const [spend] = frenzy.choice.spends;
			expect(spend).toMatchObject({
				itemId: 'bloodFrenzy',
				ruleId: 'frenzyDice',
				poolId: 'fury',
				cap: 1,
			});
			expect(spend.faces.map((face) => [face.value, face.disabled])).toEqual([
				[5, false],
				[6, true],
			]);
			expect(spendIntent(spend, [1, 0])).toEqual({
				kind: 'spendDice',
				itemId: 'bloodFrenzy',
				ruleId: 'frenzyDice',
				poolId: 'fury',
				indices: [0, 1],
			});
		});

		it('says so when the pool is empty', () => {
			const hero = dicePoolHero();
			const context = dicePoolContext({
				dicePools: [{ id: 'fury', label: 'Fury Dice', dieSize: 'd6', max: 3, faces: [] }],
			});
			const view = itemRow(hero, item(hero, 'bloodlust'), context);

			expect(view.choice?.kind === 'dice' && view.choice.spends[0].empty).toBe(
				'NIMBLE.dicePoolTracker.spendRequestEmptyPool {"label":"Fury Dice"}',
			);
		});
	});
});

describe('rangeWords', () => {
	const ability = (targets: { attackType: string; distance?: number }) =>
		({ type: 'monsterFeature', system: { activation: { targets } } }) as never;

	it('says Reach 0 for an attack that reaches only its own space', () => {
		expect(rangeWords(ability({ attackType: 'reach', distance: 0 }), heroContext())).toBe(
			`${SHARED}.reach {"distance":"0"}`,
		);
	});

	it('says the reach and the range of the targets, as before', () => {
		expect(rangeWords(ability({ attackType: 'reach', distance: 2 }), heroContext())).toBe(
			`${SHARED}.reach {"distance":"2"}`,
		);
		expect(rangeWords(ability({ attackType: 'range', distance: 8 }), heroContext())).toBe(
			`${SHARED}.range {"distance":"8"}`,
		);
		expect(rangeWords(ability({ attackType: '' }), heroContext())).toBe('');
	});
});

describe('itemRow of an unidentified object', () => {
	const sword = () => {
		const object = objectItem('sword', 'Flame Tongue');
		Object.assign(object.system, {
			identified: false,
			description: { public: '<p>A sword of fire.</p>', unidentified: '<p>A warm sword.</p>' },
		});
		return object;
	};

	it('gives a player the unidentified description', () => {
		const view = itemRow(dicePoolHero(), sword(), heroContext({ userIsGm: false }));
		expect(view.description).toBe('A warm sword.');
	});

	it('gives the GM the real description', () => {
		const view = itemRow(dicePoolHero(), sword(), heroContext({ userIsGm: true }));
		expect(view.description).toBe('A sword of fire.');
	});
});
