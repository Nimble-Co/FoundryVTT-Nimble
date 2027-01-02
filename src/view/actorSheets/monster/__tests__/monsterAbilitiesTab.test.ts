import { describe, expect, it } from 'vitest';
import {
	goblin,
	minion,
	monsterAbility,
	monsterContext,
	soloMonster,
} from '../../../../../tests/fixtures/actorSheets/monsterFixtures.ts';
import { type MonsterCardView, monsterAbilitiesTab } from '../monsterAbilitiesTab.ts';

const ABILITIES = 'NIMBLE.actorSheet.monster.abilities';

const layout = (view: ReturnType<typeof monsterAbilitiesTab>) =>
	view.groups.map((group) => [
		group.id,
		group.entries.map((entry) => `${entry.kind}:${entry.name}`),
	]);

const cardOf = (view: ReturnType<typeof monsterAbilitiesTab>, id: string) => {
	const entry = view.groups.flatMap((group) => group.entries).find((e) => e.id === id);
	if (entry?.kind !== 'card') throw new Error(`no card ${id}`);
	return entry as MonsterCardView;
};

describe('monsterAbilitiesTab', () => {
	it('lets an NPC make its own check for a nearby ability', () => {
		const actor = goblin();
		actor.nearbyOffers = [
			{
				offerId: 'token:stomp',
				itemUuid: 'Item.stomp',
				name: 'Stomp',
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
		const view = monsterAbilitiesTab(actor, monsterContext());
		expect(view.nearby?.entries).toMatchObject([
			{ name: 'Stomp', intent: { kind: 'useNearbyOffer', offerId: 'token:stomp' } },
		]);
	});

	it('groups the abilities as Features, Actions, Bloodied and Last Stand, and leaves out an empty group', () => {
		expect(layout(monsterAbilitiesTab(soloMonster(), monsterContext()))).toEqual([
			['action', ['sequence:Actions', 'card:Move & Smack', 'card:Grab & Throw']],
			['bloodied', ['card:Bloodied']],
			['lastStand', ['card:Last Stand']],
		]);
		expect(layout(monsterAbilitiesTab(goblin(), monsterContext()))).toEqual([
			['feature', ['card:Haha, Missed Me!']],
			['action', ['card:Stab', 'card:Shoot']],
		]);
	});

	describe('End transformation', () => {
		const endOf = (monster: ReturnType<typeof goblin>) =>
			monsterAbilitiesTab(monster, monsterContext()).groups.map(({ id, end }) => [id, end?.label]);

		it('is the last card of the Actions while transformed', () => {
			const transformed = goblin({ form: { name: 'Owl', canEnd: true } });

			expect(endOf(transformed)).toEqual([
				['feature', undefined],
				['action', 'NIMBLE.transformation.end'],
			]);
			expect(endOf(goblin())).toEqual([
				['feature', undefined],
				['action', undefined],
			]);
			expect(endOf(goblin({ form: { name: 'Owl', canEnd: false } }))).toEqual(endOf(goblin()));
		});

		it('is there for a monster with no Actions, and opens and closes with Expand all', () => {
			const transformed = goblin({ form: { name: 'Owl', canEnd: true } });
			transformed.items = [];

			const view = monsterAbilitiesTab(transformed, monsterContext());

			expect(view.groups).toMatchObject([
				{ id: 'action', entries: [], end: { intent: { kind: 'endActorTransformation' } } },
			]);
			expect(view.cardIds).toEqual([view.groups[0].end?.id]);
		});
	});

	it('gives the Bloodied and Last Stand groups their tone', () => {
		const groups = monsterAbilitiesTab(soloMonster(), monsterContext()).groups;

		expect(groups.map((group) => [group.label, group.tone])).toEqual([
			[`${ABILITIES}.groups.action`, undefined],
			[`${ABILITIES}.groups.bloodied`, 'bloodied'],
			[`${ABILITIES}.groups.lastStand`, 'lastStand'],
		]);
	});

	it('keeps the hand-sorted order: loose actions first, then each sequence with its actions', () => {
		const monster = soloMonster();
		monster.items.push(
			monsterAbility(monster.id, 'kick', 'Kick', 'action', 50000, { description: '<p>1d4.</p>' }),
			monsterAbility(monster.id, 'roar', 'Roar', 'action', 900000, {
				description: '<p>Loud.</p>',
				parentItemId: 'gone',
			}),
		);
		const moveAndSmack = monster.items.find((item) => item.id === 'moveAndSmack0001')!;
		moveAndSmack.sort = 400000;

		const actions = monsterAbilitiesTab(monster, monsterContext()).groups[0];

		expect(actions.entries.map((entry) => [entry.name, entry.reorder.parentId])).toEqual([
			['Kick', null],
			['Roar', null],
			['Actions', null],
			['Grab & Throw', 'sequence00000001'],
			['Move & Smack', 'sequence00000001'],
		]);
	});

	it('nests the actions of a sequence, and gives the sequence its text', () => {
		const view = monsterAbilitiesTab(
			soloMonster(),
			monsterContext({ enrichedDescriptions: { sequence00000001: '<p>enriched</p>' } }),
		);
		const [sequence] = view.groups[0].entries;

		expect(sequence).toMatchObject({
			kind: 'sequence',
			text: 'After each hero’s turn, choose one:',
			html: '<p>enriched</p>',
			reorder: { sequence: true, group: 'action' },
		});
		expect(cardOf(view, 'moveAndSmack0001').nested).toBe(true);
	});

	it('rolls an ability with activation effects and posts one without', () => {
		const view = monsterAbilitiesTab(goblin(), monsterContext());

		expect(cardOf(view, 'stab000000000001')).toMatchObject({
			roll: true,
			use: {
				label: 'NIMBLE.actorSheet.parts.abilityCard.roll {"name":"Stab"}',
				intent: { kind: 'activate', itemId: 'stab000000000001' },
			},
		});
		expect(cardOf(view, 'hahaMissedMe0001')).toMatchObject({
			roll: false,
			use: { intent: { kind: 'activate', itemId: 'hahaMissedMe0001' } },
		});
	});

	it('shows the range or the reach, and the plain text until the enriched text comes', () => {
		const shoot = cardOf(monsterAbilitiesTab(goblin(), monsterContext()), 'shoot00000000001');

		expect(shoot.range).toBe('NIMBLE.actorSheet.shared.range {"distance":"8"}');
		expect(shoot.description).toBe('1d6+2.');
		expect(shoot.descriptionHtml).toBeUndefined();
		expect(cardOf(monsterAbilitiesTab(goblin(), monsterContext()), 'stab000000000001').range).toBe(
			undefined,
		);
	});

	it('shows the uses of the charge pool of the ability, and nothing with no pool', () => {
		const context = monsterContext({
			itemPools: {
				shoot00000000001: [{ id: 'traps', label: 'Traps', current: 1, max: 1, per: 'encounter' }],
			},
		});

		expect(cardOf(monsterAbilitiesTab(goblin(), context), 'shoot00000000001').uses).toEqual({
			left: 1,
			max: 1,
			per: 'NIMBLE.actorSheet.shared.per.encounter',
		});
		expect(cardOf(monsterAbilitiesTab(goblin(), context), 'stab000000000001').uses).toBeUndefined();
	});

	it('gives the uses as a number that you type in edit mode', () => {
		const context = monsterContext({
			itemPools: {
				shoot00000000001: [{ id: 'traps', label: 'Traps', current: 0, max: 2, per: null }],
			},
		});

		expect(cardOf(monsterAbilitiesTab(goblin(), context), 'shoot00000000001').fields).toEqual([
			{
				poolId: 'traps',
				label: 'NIMBLE.actorSheet.shared.usesOf {"name":"Shoot","pool":"Traps"}',
				value: 0,
				max: 2,
				per: '',
			},
		]);
		expect(cardOf(monsterAbilitiesTab(goblin(), context), 'stab000000000001').fields).toEqual([]);
	});

	it('asks before it deletes a card, an attack sequence or a heading line, only for a user who may change the monster', () => {
		const monster = soloMonster();
		monster.items.push(monsterAbility(monster.id, 'tactics', 'Tactics', 'feature', 50000));
		const entries = (editable: boolean) =>
			monsterAbilitiesTab(monster, monsterContext({ editable })).groups.flatMap(
				(group) => group.entries,
			);

		const [heading] = entries(true);
		expect(heading).toMatchObject({ kind: 'heading', name: 'Tactics' });
		expect(heading.remove).toEqual({
			label: 'NIMBLE.actorSheet.shared.deleteName {"name":"Tactics"}',
			question: 'NIMBLE.actorSheet.shared.deleteQuestion {"name":"Tactics"}',
			confirmLabel: 'NIMBLE.actorSheet.shared.delete',
			intent: { kind: 'deleteItem', itemId: 'tactics' },
		});
		expect(entries(true).map((entry) => entry.kind)).toEqual(
			expect.arrayContaining(['heading', 'sequence', 'card']),
		);
		expect(entries(true).every((entry) => entry.remove)).toBe(true);
		expect(entries(false).every((entry) => entry.remove === null)).toBe(true);
	});

	it('offers Create Feature only to a user who may change the monster', () => {
		expect(monsterAbilitiesTab(goblin(), monsterContext()).createFeature).toEqual({
			label: 'NIMBLE.npcSheet.createFeature',
			intent: { kind: 'createFeature' },
		});
		expect(
			monsterAbilitiesTab(goblin(), monsterContext({ editable: false })).createFeature,
		).toBeNull();
	});

	it('shows an item with no description and no effects as a heading line', () => {
		const monster = goblin();
		monster.items.push(monsterAbility(monster.id, 'tactics', 'Tactics', 'feature', 50000));

		const features = monsterAbilitiesTab(monster, monsterContext()).groups[0];

		expect(features.entries[0]).toMatchObject({ kind: 'heading', name: 'Tactics' });
	});

	it('opens the item window from the pen, and drags the item only when the user may change the monster', () => {
		const stab = cardOf(monsterAbilitiesTab(minion(), monsterContext()), 'koboldStab000001');

		expect(stab.edit.intent).toEqual({ kind: 'openItem', itemId: 'koboldStab000001' });
		expect(stab.drag).toEqual({
			kind: 'item',
			uuid: 'Actor.koboldMinion0001.Item.koboldStab000001',
		});
		expect(
			cardOf(monsterAbilitiesTab(minion(), monsterContext({ editable: false })), 'koboldStab000001')
				.drag,
		).toBeNull();
	});

	it('shows an item of another type that is dropped on the monster by its kind: Actions when it rolls, else Features', () => {
		const monster = goblin();
		monster.items.push({
			...monsterAbility(monster.id, 'explodeOnDeath01', 'Explode on Death', 'feature', 300000, {
				description: '<p>When it dies, use Explode for free.</p>',
			}),
			type: 'feature',
			system: { description: '<p>When it dies, use Explode for free.</p>', activation: {} },
		});
		monster.items.push({
			...monsterAbility(monster.id, 'rope000000000001', 'Rope', 'feature', 50000),
			type: 'object',
			system: { activation: {} },
		});
		monster.items.push({
			...monsterAbility(monster.id, 'fireBolt00000001', 'Fire Bolt', 'feature', 300000, {
				damage: '1d10',
			}),
			type: 'spell',
			system: {
				description: {
					baseEffect: '<p>A bolt of fire.</p>',
					higherLevelEffect: '',
					upcastEffect: '',
				},
				activation: { effects: [{ id: 'fireBoltDamage01', type: 'damage', formula: '1d10' }] },
			},
		});

		const view = monsterAbilitiesTab(monster, monsterContext());

		expect(layout(view)).toEqual([
			['feature', ['heading:Rope', 'card:Haha, Missed Me!', 'card:Explode on Death']],
			['action', ['card:Stab', 'card:Shoot', 'card:Fire Bolt']],
		]);
		expect(cardOf(view, 'fireBolt00000001').description).toBe('A bolt of fire.');
		expect(cardOf(view, 'fireBolt00000001').reorder.cannotNest).toBe(true);
		expect(cardOf(view, 'stab000000000001').reorder.cannotNest).toBeUndefined();
		const explode = cardOf(view, 'explodeOnDeath01');
		expect(explode.edit.intent).toEqual({ kind: 'openItem', itemId: 'explodeOnDeath01' });
		expect(explode.remove?.intent).toEqual({ kind: 'deleteItem', itemId: 'explodeOnDeath01' });
	});

	it('lists the cards with text for Expand all, and says so when there are no abilities', () => {
		const view = monsterAbilitiesTab(soloMonster(), monsterContext());

		expect(view.cardIds).toEqual([
			'moveAndSmack0001',
			'grabAndThrow0001',
			'bloodied00000001',
			'lastStand0000001',
		]);
		const none = monsterAbilitiesTab(goblin({ items: [] }), monsterContext());
		expect(none.groups).toEqual([]);
		expect(none.empty).toBe(`${ABILITIES}.empty`);
	});

	describe('while transformed', () => {
		const transformed = () => {
			const monster = goblin({ form: { name: 'Wolf', canEnd: true } });
			monster.items = monster.items.map((item) =>
				['hahaMissedMe0001', 'stab000000000001'].includes(item.id)
					? { ...item, unusable: true }
					: item,
			);
			return monster;
		};
		const pools = {
			stab000000000001: [
				{ id: 'stabPool', label: 'Stab', current: 1, max: 2, hideMax: false, per: null },
			],
		};

		it('moves the Unusable abilities to a group at the bottom, with no roll, and keeps their uses', () => {
			const view = monsterAbilitiesTab(transformed(), monsterContext({ itemPools: pools }));

			expect(layout(view)).toEqual([['action', ['card:Shoot']]]);
			expect(view.unusable?.note).toBe(
				'NIMBLE.actorSheet.shared.unusable.many.abilities {"count":"2"}',
			);
			expect(view.unusable?.rows).toMatchObject([
				{ kind: 'card', name: 'Haha, Missed Me!', use: null, drag: null },
				{
					kind: 'card',
					name: 'Stab',
					use: null,
					uses: { left: 1, max: 2 },
					edit: { intent: { kind: 'openItem', itemId: 'stab000000000001' } },
					remove: { intent: { kind: 'deleteItem', itemId: 'stab000000000001' } },
				},
			]);
		});

		it('has no group after the Form', () => {
			const view = monsterAbilitiesTab(goblin(), monsterContext());

			expect(view.unusable).toBe(null);
			expect(layout(view)).toEqual([
				['feature', ['card:Haha, Missed Me!']],
				['action', ['card:Stab', 'card:Shoot']],
			]);
		});
	});
});
