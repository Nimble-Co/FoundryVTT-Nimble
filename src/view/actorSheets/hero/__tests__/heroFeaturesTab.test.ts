import { describe, expect, it } from 'vitest';
import {
	blankHero,
	featureHero,
	heroContext,
	itemState,
	monsterAbility,
} from '../../../../../tests/fixtures/actorSheets/heroFixtures.ts';
import { heroFeaturesTab } from '../heroFeaturesTab.ts';

const FEAT = 'NIMBLE.actorSheet.hero.features';

const layout = (view: ReturnType<typeof heroFeaturesTab>) =>
	view.groups.map((group) => [
		group.label,
		group.rows.map((row) => row.name),
		...(group.subgroups ?? []).map((sub) => [sub.label, sub.rows.map((row) => row.name)]),
	]);

const rowOf = (view: ReturnType<typeof heroFeaturesTab>, id: string) => {
	const row = view.groups
		.flatMap((group) => [...group.rows, ...(group.subgroups ?? []).flatMap((sub) => sub.rows)])
		.find((entry) => entry.id === id);
	if (!row) throw new Error(`no row ${id}`);
	return row;
};

describe('heroFeaturesTab', () => {
	it('nests the class features, the subclass and each selection group under the class, by level then A to Z', () => {
		const view = heroFeaturesTab(featureHero(), heroContext());

		expect(layout(view)).toEqual([
			[
				'NIMBLE.featureTypes.class',
				['Berserker', 'Intensifying Fury', 'Rage', 'Quick Tempered'],
				['Path of the Red Mist', ['Path of the Red Mist', 'Bloodlust']],
				['Savage Arsenal', ['Deathless Rage', 'Mighty Endurance']],
			],
			['NIMBLE.featureTypeHeadings.ancestry', ['Dragonborn', 'Draconic Breath']],
			['NIMBLE.featureTypeHeadings.background', ['Soldier']],
			['NIMBLE.featureTypeHeadings.boon', ['Boon of Luck']],
		]);
	});

	it('says Exotic on the Ancestry heading for an exotic ancestry', () => {
		const [, ancestry] = heroFeaturesTab(featureHero(), heroContext()).groups;

		expect(ancestry.note).toBe(`${FEAT}.exotic`);
		expect(heroFeaturesTab(blankHero(), heroContext()).groups[1].note).toBeUndefined();
	});

	it('shows the type of a boon in its facts', () => {
		const row = rowOf(heroFeaturesTab(featureHero(), heroContext()), 'boonLuck');

		expect(row.facts).toContainEqual([`${FEAT}.facts.boonType`, 'NIMBLE.boonTypes.major']);
	});

	it('shows the level at which you got a feature in its facts', () => {
		const row = rowOf(heroFeaturesTab(featureHero(), heroContext()), 'mightyEndurance');

		expect(row.facts).toContainEqual([`${FEAT}.facts.level`, '2']);
	});

	it('posts a passive feature to chat from its row, with no cost', () => {
		const row = rowOf(heroFeaturesTab(featureHero(), heroContext()), 'quickTempered');

		expect(row.use).toEqual({
			kind: 'act',
			label: `${FEAT}.post {"name":"Quick Tempered"}`,
			intent: { kind: 'activate', itemId: 'quickTempered' },
		});
		expect(row.cost).toEqual({ uses: [] });
	});

	describe('a replaced feature', () => {
		const replacedHero = () => {
			const hero = featureHero();
			const feature = hero.items.find((item) => item.id === 'deathlessRage')!;
			Object.assign(feature, { replacedBy: 'Undying Rage' });
			feature.system = {
				...feature.system,
				description: 'Stay up.',
				activation: { cost: { type: 'action', quantity: 1, isReaction: true, details: '' } },
			};
			return hero;
		};
		const context = () =>
			heroContext({
				itemState: {
					deathlessRage: itemState({
						actionCost: 1,
						pools: [{ id: 'p', label: 'Uses', current: 1, max: 1, need: 1, per: 'encounter' }],
					}),
				},
			});

		it('stays in its group with a note that says what replaces it', () => {
			const row = rowOf(heroFeaturesTab(replacedHero(), context()), 'deathlessRage');

			expect(row.note).toBe(`${FEAT}.replacedBy {"name":"Undying Rage"}`);
		});

		it('has no use, no cost marks and no uses to type, but opens its text and its window', () => {
			const row = rowOf(heroFeaturesTab(replacedHero(), context()), 'deathlessRage');

			expect([row.use, row.choice, row.cost, row.fields]).toEqual([null, null, {}, []]);
			expect(row.facts.map(([label]) => label)).not.toContain(
				'NIMBLE.actorSheet.shared.facts.cost',
			);
			expect(row.facts.map(([label]) => label)).not.toContain(
				'NIMBLE.actorSheet.shared.facts.uses',
			);
			expect(row.description).toBe('Stay up.');
			expect(row.edit).toEqual({ kind: 'openItem', itemId: 'deathlessRage' });
		});

		it('shows its own line, not why a use would be refused', () => {
			const gate = {
				code: 'insufficientCharges' as const,
				poolLabel: 'Uses',
				poolMax: 1,
				per: 'encounter' as const,
			};
			const blocked = heroContext({ itemState: { deathlessRage: itemState({ gate }) } });

			const row = rowOf(heroFeaturesTab(replacedHero(), blocked), 'deathlessRage');

			expect(row.summary).toBe('Stay up.');
		});

		it('is a normal row again when nothing replaces it', () => {
			const hero = replacedHero();
			Object.assign(hero.items.find((item) => item.id === 'deathlessRage')!, { replacedBy: null });

			const row = rowOf(heroFeaturesTab(hero, context()), 'deathlessRage');

			expect(row.note).toBeUndefined();
			expect(row.use?.kind).toBe('act');
		});
	});

	it('gives the heading of a selection group in Title Case when it has no name', () => {
		const hero = featureHero();
		const feature = hero.items.find((item) => item.id === 'deathlessRage')!;
		feature.system = { ...feature.system, group: 'brand-new-group' };

		const [classGroup] = heroFeaturesTab(hero, heroContext()).groups;

		expect(classGroup.subgroups?.map((sub) => sub.label)).toContain('Brand New Group');
	});

	it('lists the features on their own when the hero has no class', () => {
		const hero = featureHero();
		hero.items = hero.items.filter((item) => item.type !== 'class' && item.type !== 'subclass');

		expect(layout(heroFeaturesTab(hero, heroContext())).slice(0, 3)).toEqual([
			[`${FEAT}.subclass`, ['Bloodlust']],
			['NIMBLE.featureTypeHeadings.feature', ['Intensifying Fury', 'Rage', 'Quick Tempered']],
			['Savage Arsenal', ['Deathless Rage', 'Mighty Endurance']],
		]);
	});

	it('creates a feature', () => {
		const view = heroFeaturesTab(blankHero(), heroContext());

		expect(view.createFeature).toEqual({
			label: `${FEAT}.create`,
			intent: { kind: 'createItem', itemType: 'feature' },
		});
	});

	describe('monster abilities', () => {
		it("puts the Form's Features first, in a group with the name of the form", () => {
			const owlForm = { formId: 'owlForm' };
			const hero = featureHero({ form: { id: 'owlForm', name: 'Owl', canEnd: true } });
			hero.items = [
				...hero.items,
				monsterAbility('keenSight', 'Keen Sight', 'feature', owlForm),
				monsterAbility('lastHoot', 'Last Hoot', 'lastStand', owlForm),
				monsterAbility('talons', 'Talons', 'action', owlForm),
			];

			const [first] = heroFeaturesTab(hero, heroContext()).groups;

			expect([first?.id, first?.label, first?.rows.map(({ name }) => name)]).toEqual([
				'form',
				'Owl',
				['Keen Sight', 'Last Hoot'],
			]);
		});

		it('puts monster abilities that are not a part of the Form in a group of their own, last', () => {
			const hero = featureHero();
			hero.items = [...hero.items, monsterAbility('gills', 'Gills', 'feature')];

			const view = heroFeaturesTab(hero, heroContext());

			expect(layout(view).at(-1)).toEqual(['NIMBLE.featureTypeHeadings.monsterFeature', ['Gills']]);
		});
	});

	describe('while transformed', () => {
		const UNUSABLE = [
			'rage',
			'quickTempered',
			'deathlessRage',
			'mightyEndurance',
			'ancestryDragonborn',
			'bonusBreath',
			'backgroundSoldier',
		];
		const transformed = () => {
			const hero = featureHero({ form: { id: 'owlForm', name: 'Owl', canEnd: true } });
			hero.items = hero.items.map((item) =>
				UNUSABLE.includes(item.id) ? { ...item, unusable: true } : item,
			);
			return hero;
		};

		it('moves the Unusable features to a group at the bottom, in the order of the tab, with their number', () => {
			const view = heroFeaturesTab(transformed(), heroContext());

			expect(layout(view)).toEqual([
				[
					'NIMBLE.featureTypes.class',
					['Berserker', 'Intensifying Fury'],
					['Path of the Red Mist', ['Path of the Red Mist', 'Bloodlust']],
				],
				['NIMBLE.featureTypeHeadings.boon', ['Boon of Luck']],
			]);
			expect(view.unusable).toMatchObject({
				id: 'unusable-features-owlForm',
				label: 'NIMBLE.transformation.unusable.reason',
				note: 'NIMBLE.actorSheet.shared.unusable.many.features {"count":"7"}',
			});
			expect(view.unusable?.rows.map((row) => row.name)).toEqual([
				'Rage',
				'Quick Tempered',
				'Deathless Rage',
				'Mighty Endurance',
				'Dragonborn',
				'Draconic Breath',
				'Soldier',
			]);
		});

		it('shows an Unusable feature with no use, and you can still open its window', () => {
			const rage = heroFeaturesTab(transformed(), heroContext()).unusable?.rows[0];

			expect(rage).toMatchObject({
				use: null,
				choice: null,
				edit: { kind: 'openItem', itemId: 'rage' },
			});
		});

		it('has no group after the Form, and the features are back in their groups', () => {
			const view = heroFeaturesTab(featureHero(), heroContext());

			expect(view.unusable).toBe(null);
			expect(layout(view).map(([label]) => label)).toEqual([
				'NIMBLE.featureTypes.class',
				'NIMBLE.featureTypeHeadings.ancestry',
				'NIMBLE.featureTypeHeadings.background',
				'NIMBLE.featureTypeHeadings.boon',
			]);
		});
	});
});
