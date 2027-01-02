import { describe, expect, it } from 'vitest';
import {
	blankHero,
	dicePoolContext,
	dicePoolHero,
	featureItem,
	heroContext,
	heroTurn,
	manaCaster,
	monsterAbility,
	shepherd,
	spellItem,
	weaponItem,
} from '../../../../../tests/fixtures/actorSheets/heroFixtures.ts';
import { moment } from '../../../../../tests/fixtures/lastsUntil.ts';
import { heroActionsTab } from '../heroActionsTab.ts';
import type { HeroRowGroup, HeroRowView } from '../heroRows.ts';

const ACTIONS = 'NIMBLE.actorSheet.hero.actions';
const REACH_1 = 'NIMBLE.actorSheet.shared.reach {"distance":"1"}';

const group = (groups: HeroRowGroup[], id: string) => groups.find((entry) => entry.id === id);
const names = (rows: HeroRowView[] | undefined) => rows?.map((row) => row.name);
const row = (groups: HeroRowGroup[], id: string) =>
	groups.flatMap((entry) => entry.rows).find((entry) => entry.id === id);

describe('heroActionsTab', () => {
	it('renders an actionable row for an ability offered by a nearby token', () => {
		const hero = blankHero();
		hero.nearbyOffers = [
			{
				offerId: 'token:stomp',
				itemUuid: 'Item.stomp',
				name: "Stompy's Stomp",
				img: '',
				sourceName: 'Stompy',
				replaces: 'attack',
				checkSkill: 'influence',
				checkDc: 10,
				range: 6,
				whoMayUse: 'any',
				usesPerCreature: 1,
				usesLeft: 1,
			},
		];
		const { turnGroups } = heroActionsTab(hero, heroContext());
		expect(group(turnGroups, 'nearby')?.rows).toMatchObject([
			{
				fields: [],
				summary: expect.stringContaining('checkVsDC'),
				facts: [
					['NIMBLE.actorSheet.shared.facts.range', expect.stringContaining('nearbyRange')],
					['NIMBLE.actorSheet.shared.facts.uses', expect.stringContaining('nearbyOnce')],
				],
				use: {
					kind: 'act',
					label: expect.stringContaining("Stompy's Stomp"),
					intent: { kind: 'useNearbyOffer', offerId: 'token:stomp' },
				},
			},
		]);
	});

	it('keeps the group planner available after the last command of a turn', () => {
		const command = {
			identifier: 'wisps',
			sourceId: 'custom',
			name: 'Wisp',
			img: '',
			attack: 'Spark',
			formula: '2d4',
			walk: 7,
			reach: 1,
			cost: 2,
			limit: 1,
			grouped: true,
			ownTurn: true,
			turnKey: 'slot',
			members: ['one', 'two'].map((tokenId) => ({ tokenId, itemId: 'spark', castId: tokenId })),
		};
		const hero = blankHero();
		hero.minionCommands = [command];
		const current = () =>
			group(
				heroActionsTab(
					hero,
					heroContext({ combat: heroTurn({ isTurn: true, actions: { current: 3 } }) }),
				).turnGroups,
				'features',
			)?.rows;
		expect(current()).toMatchObject([
			{
				cost: { actions: 2 },
				use: { kind: 'act', intent: { kind: 'commandMinions', identifier: 'wisps' } },
			},
		]);
		hero.minionCommands = [{ ...command, turnKey: null }];
		expect(current()).toMatchObject([
			{
				state: 'used',
				summary: 'NIMBLE.actorSheet.hero.companions.commandUsed',
				use: { kind: 'act', intent: { kind: 'commandMinions' } },
			},
		]);
	});

	describe('the form', () => {
		it('has its own group first while transformed, with End transformation for free', () => {
			const [form] = heroActionsTab(
				blankHero({ form: { name: 'Owl', canEnd: true } }),
				heroContext(),
			).turnGroups;

			expect(form.label).toBe('Owl');
			expect(form.rows).toMatchObject([
				{
					name: 'NIMBLE.transformation.end',
					summary: 'NIMBLE.transformation.endHint',
					cost: { free: true },
					use: { kind: 'act', intent: { kind: 'endActorTransformation' } },
					edit: null,
					drag: null,
				},
			]);
		});

		it("lists the Form's Actions before End transformation, each action under its attack sequence", () => {
			const owlForm = { formId: 'owlForm' };
			const hero = blankHero({ form: { id: 'owlForm', name: 'Owl', canEnd: true } });
			hero.items = [
				monsterAbility('sequence', 'Attack Sequence', 'attackSequence', owlForm),
				monsterAbility('beak', 'Beak', 'action', {
					...owlForm,
					parentItemId: 'sequence',
					cost: { type: 'action', quantity: 1 },
					damage: ['1d6', 'piercing'],
				}),
				monsterAbility('talons', 'Talons', 'action', {
					...owlForm,
					cost: { type: 'action', quantity: 1 },
					damage: ['1d4+2', 'slashing'],
				}),
				monsterAbility('keenSight', 'Keen Sight', 'feature', owlForm),
			];

			const [form] = heroActionsTab(hero, heroContext()).turnGroups;

			expect(form.rows.map(({ name, indent, summary }) => [name, indent, summary])).toEqual([
				['Attack Sequence', undefined, undefined],
				['Beak', true, `1d6, ${REACH_1}`],
				['Talons', undefined, `1d4+2, ${REACH_1}`],
				['NIMBLE.transformation.end', undefined, 'NIMBLE.transformation.endHint'],
			]);
			expect(row([form], 'sequence')?.cost).toEqual({ uses: [] });
			expect(row([form], 'talons')).toMatchObject({
				cost: { actions: 1 },
				use: { kind: 'act', intent: { kind: 'activate', itemId: 'talons' } },
			});
		});

		it('leaves a later damage step that throws no dice off the summary, and shows the count of the others', () => {
			const form = { formId: 'packForm' };
			const thunderfang = monsterAbility('thunderfang', 'Thunderfang', 'action', {
				...form,
				cost: { type: 'action', quantity: 1 },
			});
			thunderfang.system.activation = {
				...(thunderfang.system.activation as object),
				effects: [
					{ type: 'damage', formula: '1d4+@level', damageType: 'piercing' },
					{ type: 'damage', formula: '(@pools.thunderfang.current)d4', damageType: 'lightning' },
					{ type: 'damage', formula: '(@cost.mana)d8', damageType: 'lightning' },
				],
			};
			const summary = (dice: number) => {
				const hero = blankHero({
					form: { id: 'packForm', name: 'Beast of the Pack', canEnd: true },
				});
				hero.items = [thunderfang];
				const values: Record<string, string> = {
					level: '6',
					'pools.thunderfang.current': String(dice),
				};
				const context = heroContext({
					formula: (text) => text.replace(/@([\w.]+)/g, (_, key: string) => values[key] ?? '0'),
				});
				return row(heroActionsTab(hero, context).turnGroups, 'thunderfang')?.summary;
			};

			expect(summary(2)).toBe(`1d4+6 + 2d4, ${REACH_1}`);
			expect(summary(0)).toBe(`1d4+6, ${REACH_1}`);
		});

		it('leaves the damage that only a crit adds off the summary', () => {
			const sting = monsterAbility('sting', 'Sting', 'action', {
				cost: { type: 'action', quantity: 1 },
			});
			sting.system.activation = {
				...(sting.system.activation as object),
				effects: [
					{
						type: 'damage',
						formula: '1d4',
						damageType: 'piercing',
						on: { criticalHit: [{ type: 'damage', formula: '6', damageType: 'acid' }] },
					},
					{ type: 'damage', formula: '18', damageType: 'acid' },
				],
			};
			const hero = blankHero();
			hero.items = [sting];

			expect(row(heroActionsTab(hero, heroContext()).turnGroups, 'sting')?.summary).toBe(
				`1d4 + 18, ${REACH_1}`,
			);
		});

		it("shows the damage of a save's shared roll on the summary", () => {
			const stomp = monsterAbility('stomp', 'Stomp', 'action', {
				cost: { type: 'action', quantity: 1 },
			});
			stomp.system.activation = {
				...(stomp.system.activation as object),
				effects: [
					{
						type: 'savingThrow',
						savingThrowType: 'dexterity',
						on: {},
						sharedRolls: [{ type: 'damage', formula: '2d6', damageType: 'bludgeoning' }],
					},
				],
			};
			const hero = blankHero();
			hero.items = [stomp];

			expect(row(heroActionsTab(hero, heroContext()).turnGroups, 'stomp')?.summary).toContain(
				'2d6',
			);
		});

		it('puts other monster actions with the features that act, and a monster reaction with the reactions', () => {
			const hero = blankHero();
			hero.items = [
				monsterAbility('gore', 'Gore', 'action', { cost: { type: 'action', quantity: 1 } }),
				monsterAbility('snap', 'Snap', 'action', { cost: { isReaction: true } }),
			];

			const view = heroActionsTab(hero, heroContext());

			expect(names(group(view.turnGroups, 'features')?.rows)).toEqual(['Gore']);
			expect(names(group(view.reactionGroups, 'reactions')?.rows)).toContain('Snap');
		});

		it.each([
			['in the normal form', null],
			['for a user who cannot end it', { name: 'Owl', canEnd: false }],
		])('is not there %s', (_case, form) => {
			const { turnGroups } = heroActionsTab(blankHero({ form }), heroContext());
			const ids = turnGroups.map(({ id }) => id);

			expect(ids).toEqual(['weapons', 'heroic']);
		});
	});

	describe('weapons', () => {
		it('shows the equipped weapons and Unarmed Strike, A to Z', () => {
			const view = heroActionsTab(dicePoolHero(), dicePoolContext());

			expect(names(group(view.turnGroups, 'weapons')?.rows)).toEqual([
				'Greataxe',
				'NIMBLE.ui.heroicActions.unarmedStrike',
			]);
		});

		it('says how to attack with a weapon when the hero carries one but none is equipped', () => {
			const hero = blankHero();
			hero.items.push(weaponItem('sword', 'Sword', { equipped: false }));

			const weapons = group(heroActionsTab(hero, heroContext()).turnGroups, 'weapons');

			expect(weapons?.hint).toBe(`${ACTIONS}.equipHint`);
			expect(names(weapons?.rows)).toEqual(['NIMBLE.ui.heroicActions.unarmedStrike']);
		});

		it('has no hint for a hero with no weapon', () => {
			expect(group(heroActionsTab(blankHero(), heroContext()).turnGroups, 'weapons')?.hint).toBe(
				undefined,
			);
		});

		it('attacks with a weapon through the item activation, and with Unarmed Strike', () => {
			const view = heroActionsTab(dicePoolHero(), dicePoolContext());

			expect(row(view.turnGroups, 'greataxe')?.use).toMatchObject({
				kind: 'act',
				intent: { kind: 'activate', itemId: 'greataxe' },
			});
			expect(row(view.turnGroups, 'heroic-unarmedStrike')?.use).toMatchObject({
				kind: 'act',
				intent: { kind: 'unarmedStrike' },
			});
		});
	});

	describe('features', () => {
		it('lists the features that act, and not the passive ones', () => {
			const view = heroActionsTab(dicePoolHero(), dicePoolContext());

			expect(names(group(view.turnGroups, 'features')?.rows)).toEqual([
				'Blood Frenzy',
				'Bloodlust',
				'Rage',
			]);
		});

		it('shows Free for a feature with no action cost', () => {
			const view = heroActionsTab(dicePoolHero(), dicePoolContext());

			expect(row(view.turnGroups, 'bloodlust')?.cost).toMatchObject({ free: true });
			expect(row(view.turnGroups, 'rage')?.cost).toMatchObject({ actions: 1 });
		});

		it('has no Features group when no feature acts', () => {
			expect(group(heroActionsTab(blankHero(), heroContext()).turnGroups, 'features')).toBe(
				undefined,
			);
		});
	});

	describe('spells', () => {
		it.each([
			{ where: 'in combat', combat: heroTurn() },
			{ where: 'outside combat', combat: null },
		])('swaps Lifebinding Spirit for its action until dismissal $where', ({ combat }) => {
			const hero = shepherd(false);
			hero.items.push(spellItem('light', 'Light'));
			hero.system.summons![0].rules.endConditions = [
				moment({ kind: 'event', event: 'useAgain' }),
				moment({ kind: 'event', event: 'safeRest' }),
			];
			const context = heroContext({ combat });
			const actions = () => heroActionsTab(hero, context).turnGroups;

			expect(row(actions(), 'spirit')).toBeDefined();
			expect(row(actions(), 'spiritHeal')).toBeUndefined();

			hero.activeSummons = shepherd(true).activeSummons;
			const summoned = actions();
			expect(row(summoned, 'spirit')).toBeUndefined();
			expect(row(summoned, 'spiritHeal')?.use).toMatchObject({ kind: 'act' });
			expect(!!row(summoned, 'light')).toBe(!!combat);

			hero.activeSummons = [];
			expect(row(actions(), 'spiritHeal')).toBeUndefined();
			expect(row(actions(), 'spirit')?.use).toMatchObject({ kind: 'act' });
		});

		it('keeps the spell available when only another summon is in play', () => {
			const hero = shepherd(true);
			hero.activeSummons[0].summonIdentifier = 'greater-shadow';
			const { turnGroups } = heroActionsTab(hero, heroContext({ combat: heroTurn() }));

			expect(row(turnGroups, 'spirit')).toBeDefined();
			expect(row(turnGroups, 'spiritHeal')).toBeUndefined();
		});

		it('uses each summon’s combat end condition to decide which spells to show', () => {
			const hero = shepherd(false);
			const spirit = hero.system.summons![0];
			hero.items.push(spellItem('shadow', 'Summon Shadow'));
			hero.system.summons!.push({
				...spirit,
				sourceId: 'shadow',
				source: 'Summon Shadow',
				identifier: 'shadow-minion',
				rules: {
					...spirit.rules,
					endConditions: [moment({ kind: 'event', event: 'combatEnd' })],
				},
			});

			const spells = (context: ReturnType<typeof heroContext>) =>
				names(group(heroActionsTab(hero, context).turnGroups, 'spells')?.rows);
			expect(spells(heroContext())).toEqual(['Lifebinding Spirit']);
			expect(spells(heroContext({ combat: heroTurn() }))).toEqual([
				'Lifebinding Spirit',
				'Summon Shadow',
			]);
		});

		it('hides a blocked summon while pending or placed but permits other choices and replacements', () => {
			const hero = shepherd(true);
			const cast = hero.activeSummons[0];
			const summon = hero.system.summons![0];
			hero.system.summonNeeds = [];
			summon.rules.endConditions = [];
			summon.rules.atCap = 'block';
			summon.sourceId = 'call';
			hero.items.push(featureItem('call', 'Call Ally', { cost: { type: 'action' } }));
			const call = () => row(heroActionsTab(hero, heroContext()).turnGroups, 'call');
			expect(call()).toBeUndefined();
			hero.activeSummons = [{ ...cast, count: 0, pendingCount: 1 }];
			expect(call()).toBeUndefined();
			summon.rules.atCap = 'replaceOldest';
			expect(call()?.use?.kind).toBe('act');
			summon.rules.atCap = 'block';
			hero.system.summons!.push({ ...summon, identifier: 'another' });
			expect(call()?.use?.kind).toBe('act');
		});

		it('keeps a homebrew feature on Actions if any of its summons lasts beyond combat', () => {
			const hero = shepherd(false);
			const summons = hero.system.summons!;
			const familiar = { ...summons[0], sourceId: 'call', identifier: 'familiar' };
			hero.items.push(featureItem('call', 'Call Ally', { cost: { type: 'action' } }));
			summons.push({
				...familiar,
				identifier: 'guardian',
				rules: {
					...familiar.rules,
					endConditions: [moment({ kind: 'event', event: 'combatEnd' })],
				},
			});

			const actions = () => heroActionsTab(hero, heroContext()).turnGroups;
			expect(row(actions(), 'call')).toBeUndefined();
			summons.push(familiar);
			expect(row(actions(), 'call')).toBeDefined();
		});

		it('shows ordinary spells only in combat', () => {
			expect(group(heroActionsTab(manaCaster(), heroContext()).turnGroups, 'spells')).toBe(
				undefined,
			);

			const inCombat = heroActionsTab(manaCaster(), heroContext({ combat: heroTurn() }));

			expect(names(group(inCombat.turnGroups, 'spells')?.rows)).toEqual([
				'Chillcraft',
				'Flame Dart',
				'Ice Lance',
				'Ignite',
			]);
		});

		it('puts a reaction spell in Reactions, in combat only', () => {
			const outOfCombat = heroActionsTab(manaCaster(), heroContext());
			const inCombat = heroActionsTab(manaCaster(), heroContext({ combat: heroTurn() }));

			expect(row(outOfCombat.reactionGroups, 'frostShield')).toBe(undefined);
			expect(row(inCombat.reactionGroups, 'frostShield')).toBeDefined();
		});
	});

	describe('heroic actions', () => {
		it('has Assess and Move', () => {
			const view = heroActionsTab(blankHero(), heroContext());

			expect(names(group(view.turnGroups, 'heroic')?.rows)).toEqual([
				'NIMBLE.ui.heroicActions.actions.assess.label',
				'NIMBLE.ui.heroicActions.actions.move.label',
			]);
		});

		it('moves for 1 action', () => {
			const move = row(heroActionsTab(blankHero(), heroContext()).turnGroups, 'heroic-move');

			expect(move?.use).toMatchObject({ kind: 'act', intent: { kind: 'move' } });
			expect(move?.cost).toMatchObject({ actions: 1 });
			expect(move?.drag).toEqual({
				kind: 'heroicAction',
				actionId: 'move',
				actionType: 'action',
				name: 'NIMBLE.ui.heroicActions.actions.move.label',
			});
		});

		it('shows each Speed of the hero on the Move row, walking first', () => {
			const hero = blankHero({
				system: { attributes: { movement: { walk: 7, fly: 10, climb: 0, swim: 4, burrow: 0 } } },
			});

			expect(row(heroActionsTab(hero, heroContext()).turnGroups, 'heroic-move')?.summary).toBe(
				`${ACTIONS}.speed {"speed":"7"}, ${ACTIONS}.otherSpeed.fly {"speed":"10"}, ${ACTIONS}.otherSpeed.swim {"speed":"4"}`,
			);
		});

		it('shows only the walking Speed of a hero that has no other Speed', () => {
			const move = row(heroActionsTab(blankHero(), heroContext()).turnGroups, 'heroic-move');

			expect(move?.summary).toBe(`${ACTIONS}.speed {"speed":"6"}`);
		});

		it('Assess: choose one of three options, then a skill, then roll', () => {
			const assess = row(heroActionsTab(blankHero(), heroContext()).turnGroups, 'heroic-assess');

			expect(assess?.use?.kind).toBe('choose');
			if (assess?.choice?.kind !== 'twoStep') throw new Error('no two-step choice');
			expect(assess.choice.backLabel).toBe('NIMBLE.actorSheet.hero.actions.back');
			expect(assess.choice.options.map((option) => option.id)).toEqual([
				'ask-question',
				'create-opening',
				'anticipate-danger',
			]);
			const skills = assess.choice.options[1].next.options;
			expect(skills).toHaveLength(10);
			expect(skills[0]).toEqual({
				label: 'NIMBLE.skills.arcana −1',
				intent: { kind: 'assess', option: 'create-opening', skill: 'arcana' },
			});
		});
	});

	describe('reactions', () => {
		it('has the four heroic reactions and the reaction features, A to Z', () => {
			const view = heroActionsTab(dicePoolHero(), dicePoolContext());

			expect(view.reactionGroups[0].rows.map((entry) => entry.id)).toEqual([
				'heroic-defend',
				'heroic-help',
				'heroic-interpose',
				'heroic-opportunity',
				'thatAllYouGot',
			]);
		});

		it('leaves out a replaced feature, in Reactions and with the features that act', () => {
			const hero = dicePoolHero();
			for (const item of hero.items.filter(({ id }) => id === 'thatAllYouGot' || id === 'rage'))
				Object.assign(item, { replacedBy: 'Something Better' });

			const view = heroActionsTab(hero, dicePoolContext());

			expect(row(view.reactionGroups, 'thatAllYouGot')).toBe(undefined);
			expect(row(view.turnGroups, 'rage')).toBe(undefined);
		});

		it('puts the first sentence of a reaction that is not spent on its line', () => {
			const defend = row(
				heroActionsTab(blankHero(), heroContext()).reactionGroups,
				'heroic-defend',
			);

			expect(defend?.description).toBeTruthy();
			expect(defend?.summary).toBe(defend?.description);
		});

		it('names the target in the choice step and never blocks without one', () => {
			const none = row(heroActionsTab(blankHero(), heroContext()).reactionGroups, 'heroic-defend');
			const one = row(
				heroActionsTab(blankHero(), heroContext({ targets: ['Goblin'] })).reactionGroups,
				'heroic-help',
			);

			expect(none?.choice).toMatchObject({
				kind: 'options',
				lines: [`${ACTIONS}.noTarget`],
				options: [{ intent: { kind: 'reaction', reaction: 'defend' } }],
			});
			expect(one?.choice).toMatchObject({ lines: [`${ACTIONS}.target {"name":"Goblin"}`] });
		});

		it('Opportunity Attack: the equipped melee weapons and Unarmed Strike', () => {
			const hero = dicePoolHero();
			hero.items.push(weaponItem('bow', 'Bow', { properties: ['range'], attackType: 'range' }));
			hero.items.push(weaponItem('dagger', 'Dagger', { properties: ['thrown'] }));
			hero.items.push(
				weaponItem('stowed', 'Stowed Sword', { equipped: false, properties: ['thrown'] }),
			);

			const opportunity = row(
				heroActionsTab(hero, dicePoolContext()).reactionGroups,
				'heroic-opportunity',
			);

			expect(opportunity?.choice?.kind === 'options' && opportunity.choice.options).toEqual([
				{ label: 'Dagger', intent: { kind: 'opportunityAttack', weaponId: 'dagger' } },
				{ label: 'Greataxe', intent: { kind: 'opportunityAttack', weaponId: 'greataxe' } },
				{
					label: 'NIMBLE.ui.heroicActions.unarmedStrike',
					intent: { kind: 'opportunityAttack', weaponId: null },
				},
			]);
		});

		it('Opportunity Attack leaves out an Unusable weapon, and Unarmed Strike when it is Unusable', () => {
			const hero = dicePoolHero({
				form: { name: 'Owl', canEnd: true, unarmedStrikeUnusable: true },
			});
			hero.items.push({ ...weaponItem('dagger', 'Dagger'), unusable: true });

			const opportunity = row(
				heroActionsTab(hero, dicePoolContext()).reactionGroups,
				'heroic-opportunity',
			);

			expect(opportunity?.choice?.kind === 'options' && opportunity.choice.options).toEqual([
				{ label: 'Greataxe', intent: { kind: 'opportunityAttack', weaponId: 'greataxe' } },
			]);
		});

		it('greys a reaction that a Cannot use rule stops, with its reason, and keeps the others', () => {
			const hero = blankHero({
				system: {
					cannotUse: [{ actions: ['defend', 'opportunityAttack'], source: 'Heavy Chains' }],
				},
			});
			const combat = heroTurn({ isTurn: false, reactionsSpent: ['defend'] });
			const rows = heroActionsTab(hero, heroContext({ combat })).reactionGroups;

			for (const [id, action] of [
				['heroic-defend', 'Defend'],
				['heroic-opportunity', 'Opportunity Attack'],
			]) {
				const reason = `Heavy Chains: you cannot use ${action}.`;
				expect(row(rows, id)).toMatchObject({
					state: 'out',
					summary: reason,
					use: { kind: 'blocked', reason },
					choice: null,
				});
			}
			expect(row(rows, 'heroic-interpose')).toMatchObject({ use: { kind: 'choose' } });
			expect(row(rows, 'heroic-help')?.state).toBeUndefined();
		});

		it('marks a reaction used this round, and still lets you open it', () => {
			const combat = heroTurn({ isTurn: false, reactionsSpent: ['defend'] });
			const defend = row(
				heroActionsTab(blankHero(), heroContext({ combat })).reactionGroups,
				'heroic-defend',
			);

			expect(defend).toMatchObject({
				state: 'used',
				tag: 'NIMBLE.actorSheet.shared.used',
				use: { kind: 'choose' },
			});
		});

		it('notes when reactions apply, and shows them first when it is not your turn', () => {
			const out = heroActionsTab(blankHero(), heroContext());
			const notYourTurn = heroActionsTab(
				blankHero(),
				heroContext({ combat: heroTurn({ isTurn: false }) }),
			);

			expect(out.reactionGroups[0]).toMatchObject({
				note: `${ACTIONS}.reactionsNote.outOfCombat`,
				now: false,
			});
			expect(out.reactionsFirst).toBe(false);
			expect(notYourTurn.reactionGroups[0]).toMatchObject({
				note: `${ACTIONS}.reactionsNote.notYourTurn`,
				now: true,
			});
			expect(notYourTurn.reactionsFirst).toBe(true);
		});
	});

	it('turns no row off out of combat', () => {
		const view = heroActionsTab(dicePoolHero(), dicePoolContext());
		const rows = [...view.turnGroups, ...view.reactionGroups].flatMap((entry) => entry.rows);

		expect(rows.filter((entry) => entry.use?.kind === 'blocked')).toEqual([]);
	});

	describe('while transformed', () => {
		const transformed = () => {
			const hero = dicePoolHero({
				form: { name: 'Owl', canEnd: true, unarmedStrikeUnusable: true },
			});
			hero.items = hero.items.map((item) =>
				['greataxe', 'rage', 'thatAllYouGot'].includes(item.id)
					? { ...item, unusable: true }
					: item,
			);
			return hero;
		};

		it('moves the Unusable things, Unarmed Strike too, to a group at the bottom with no use', () => {
			const view = heroActionsTab(transformed(), dicePoolContext());

			expect(view.turnGroups.map((entry) => [entry.id, names(entry.rows)])).toEqual([
				['form', ['NIMBLE.transformation.end']],
				['weapons', []],
				['features', ['Blood Frenzy', 'Bloodlust']],
				[
					'heroic',
					[
						'NIMBLE.ui.heroicActions.actions.assess.label',
						'NIMBLE.ui.heroicActions.actions.move.label',
					],
				],
			]);
			// the Javelin is not equipped: the hint says how to attack with it
			expect(group(view.turnGroups, 'weapons')?.hint).toBe(`${ACTIONS}.equipHint`);
			expect(view.reactionGroups[0].rows.map((entry) => entry.id)).toEqual([
				'heroic-defend',
				'heroic-help',
				'heroic-interpose',
				'heroic-opportunity',
			]);
			expect(view.unusable?.note).toBe(
				'NIMBLE.actorSheet.shared.unusable.many.actions {"count":"4"}',
			);
			expect(view.unusable?.rows.map((entry) => [entry.name, entry.use])).toEqual([
				['Greataxe', null],
				['NIMBLE.ui.heroicActions.unarmedStrike', null],
				['Rage', null],
				['That all you got?!', null],
			]);
		});

		it('has no Weapons group when no weapon and no Unarmed Strike is usable', () => {
			const hero = transformed();
			hero.items = hero.items.filter((item) => item.id !== 'javelin');

			expect(group(heroActionsTab(hero, dicePoolContext()).turnGroups, 'weapons')).toBe(undefined);
		});

		it('has no group after the Form, and the Weapons group is back', () => {
			const view = heroActionsTab(dicePoolHero(), dicePoolContext());

			expect(view.unusable).toBe(null);
			expect(names(group(view.turnGroups, 'weapons')?.rows)).toEqual([
				'Greataxe',
				'NIMBLE.ui.heroicActions.unarmedStrike',
			]);
		});
	});
});
