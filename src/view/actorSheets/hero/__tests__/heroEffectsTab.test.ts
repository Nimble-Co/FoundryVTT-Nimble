import { describe, expect, it } from 'vitest';
import {
	blankHero,
	conditionLike,
	effectLike,
	effectsContext,
	effectsHero,
	heroContext,
} from '../../../../../tests/fixtures/actorSheets/heroFixtures.ts';
import { effectsOnHero, heroEffectsTab } from '../heroEffectsTab.ts';

const FX = 'NIMBLE.actorSheet.shared.effects';

const layout = (view: ReturnType<typeof heroEffectsTab>) =>
	view.groups.map((group) => [group.label, group.note, group.rows.map((row) => row.name)]);

const rowOf = (view: ReturnType<typeof heroEffectsTab>, id: string) => {
	const row = view.groups.flatMap((group) => group.rows).find((entry) => entry.id === id);
	if (!row) throw new Error(`no row ${id}`);
	return row;
};

describe('heroEffectsTab', () => {
	it('lists the active effects, the conditions on the hero and the passive effects, A to Z, with counts', () => {
		const view = heroEffectsTab(effectsHero(), effectsContext());

		expect(layout(view)).toEqual([
			[`${FX}.active`, '2', ['Bless', 'Rage']],
			['NIMBLE.actorSheet.hero.effects.conditionsOn', '1', ['Dazed']],
			[`${FX}.passive`, '2', ['Armor', 'Old Blessing']],
		]);
	});

	it('leaves out an empty group, and has one line when every group is empty', () => {
		const view = heroEffectsTab(blankHero(), heroContext());

		expect(layout(view)).toEqual([]);
		expect(view.empty).toBe(`${FX}.noEffects`);
		expect(heroEffectsTab(effectsHero(), effectsContext()).empty).toBeNull();
	});

	it('counts the active effects and the conditions, not the passive effects', () => {
		expect(effectsOnHero(effectsHero(), effectsContext())).toBe(3);
		expect(effectsOnHero(blankHero(), heroContext())).toBe(0);
	});

	describe('Inspiration', () => {
		const IN = 'NIMBLE.actorSheet.hero.effects.inspiration';
		const inspired = () => {
			const hero = effectsHero();
			hero.system.resources.inspiration = true;
			return hero;
		};

		it('is an active effect, A to Z with the others, and counts on the tab', () => {
			const view = heroEffectsTab(inspired(), effectsContext());

			expect(layout(view)[0]).toEqual([`${FX}.active`, '3', ['Bless', `${IN}.name`, 'Rage']]);
			expect(effectsOnHero(inspired(), effectsContext())).toBe(4);
		});

		it('shows under Active effects when it is the only effect', () => {
			const hero = blankHero();
			hero.system.resources.inspiration = true;
			const view = heroEffectsTab(hero, heroContext());

			expect(layout(view)).toEqual([[`${FX}.active`, '1', [`${IN}.name`]]]);
			expect(view.empty).toBeNull();
		});

		it('ends from its row with no question, and lasts until a Safe Rest', () => {
			const row = rowOf(heroEffectsTab(inspired(), effectsContext()), 'inspiration');

			expect(row).toMatchObject({
				icon: 'fa-solid fa-star',
				description: `${IN}.description`,
				cost: { text: `${IN}.lasts` },
				facts: [[`${FX}.facts.lasts`, `${IN}.lasts`]],
				use: {
					kind: 'act',
					label: 'NIMBLE.actorSheet.shared.endName {"name":"' + `${IN}.name` + '"}',
					intent: { kind: 'setInspiration', value: false },
				},
				edit: null,
			});
			expect(row.summary, 'the first sentence of the description').toBe(`${IN}.description`);
		});

		it('is not on the tab when the hero has none', () => {
			const view = heroEffectsTab(effectsHero(), effectsContext());

			expect(view.groups.flatMap((group) => group.rows).map((row) => row.id)).not.toContain(
				'inspiration',
			);
		});
	});

	it('asks before it removes an effect that an item use gave, and names each pool that its end empties', () => {
		const row = rowOf(heroEffectsTab(effectsHero(), effectsContext()), 'effect-rageEffect');

		expect(row.use).toEqual({
			kind: 'ask',
			ask: {
				label: `${FX}.removeName {"name":"Rage"}`,
				question: `${FX}.removeQuestion {"name":"Rage"} NIMBLE.ui.effectPoolLost {"pool":"Fury Dice"}`,
				confirmLabel: `${FX}.remove`,
				intent: { kind: 'removeEffect', effectId: 'rageEffect', itemId: null },
			},
		});
		expect(row.state).toBeUndefined();
		expect(row.summary).toBe('until you drop to 0 HP');
		expect(row.facts).toContainEqual([`${FX}.facts.from`, `${FX}.fromItem {"name":"Rage"}`]);
	});

	it('asks before it removes a timed effect', () => {
		const row = rowOf(heroEffectsTab(effectsHero(), effectsContext()), 'effect-bless');

		expect(row.use).toEqual({
			kind: 'ask',
			ask: {
				label: `${FX}.removeName {"name":"Bless"}`,
				question: `${FX}.removeQuestion {"name":"Bless"}`,
				confirmLabel: `${FX}.remove`,
				intent: { kind: 'removeEffect', effectId: 'bless', itemId: null },
			},
		});
		expect(row.summary).toBe('3 rounds');
		expect(row.description).toBe('Add 1d4.');
		expect(row.edit).toEqual({ kind: 'openEffect', effectId: 'bless', itemId: null });
	});

	it('asks before it removes a condition, and names where it comes from', () => {
		const row = rowOf(heroEffectsTab(effectsHero(), effectsContext()), 'condition-dazed');

		expect(row.use).toMatchObject({
			kind: 'ask',
			ask: { intent: { kind: 'setCondition', conditionId: 'dazed', active: false } },
		});
		expect(row.description).toBe('You lose 1 action.');
		expect(row.summary, 'the short text is in the open row').toBeUndefined();
	});

	it('the pen of a condition opens the effect that gives it; one the system sets has none', () => {
		const context = effectsContext({
			conditions: [
				conditionLike({ id: 'dazed', name: 'Dazed', active: true, effectId: 'dazedEffect' }),
				conditionLike({ id: 'prone', name: 'Prone', active: true }),
			],
		});
		const view = heroEffectsTab(effectsHero(), context);

		expect(rowOf(view, 'condition-dazed').edit).toEqual({
			kind: 'openEffect',
			effectId: 'dazedEffect',
			itemId: null,
		});
		expect(rowOf(view, 'condition-prone').edit).toBeNull();
	});

	it('reads Lasts Until with the source on the facts line', () => {
		const hero = effectsHero();
		hero.effects.push(
			effectLike({
				id: 'snow',
				name: 'Blinded',
				lastsUntil: 'Until the end of your next turn',
				sourceName: 'Snowblind',
			}),
		);

		const row = rowOf(heroEffectsTab(hero, effectsContext()), 'effect-snow');

		expect(row.summary).toBe('Until the end of your next turn - Snowblind');
		expect(row.summaryIcon).toBe('fa-solid fa-hourglass-half');
	});

	it('tags an effect or a condition that has more than one stack with the count', () => {
		const hero = effectsHero();
		hero.effects.push(effectLike({ id: 'song', name: 'Song', stacks: 3 }));
		hero.effects.push(effectLike({ id: 'one', name: 'Once', stacks: 1 }));
		const context = effectsContext();
		context.conditions = context.conditions.map((condition) =>
			condition.id === 'dazed' ? { ...condition, stacks: 2 } : condition,
		);
		const view = heroEffectsTab(hero, context);

		expect(rowOf(view, 'effect-song').tag).toBe(`${FX}.stacks {"count":"3"}`);
		expect(rowOf(view, 'effect-one').tag).toBeUndefined();
		expect(rowOf(view, 'condition-dazed').tag).toBe(`${FX}.stacks {"count":"2"}`);
	});

	it('says on the row of a dormant condition that it does nothing now', () => {
		const context = effectsContext();
		context.conditions = context.conditions.map((condition) =>
			condition.id === 'dazed' ? { ...condition, dormant: true } : condition,
		);
		const row = rowOf(heroEffectsTab(effectsHero(), context), 'condition-dazed');

		expect(row.tag).toBe(`${FX}.dormant`);
		expect(row.facts).toContainEqual([`${FX}.facts.now`, `${FX}.dormantFact`]);

		context.conditions = context.conditions.map((condition) =>
			condition.id === 'dazed' ? { ...condition, stacks: 2 } : condition,
		);
		const stacked = rowOf(heroEffectsTab(effectsHero(), context), 'condition-dazed');
		expect(stacked.tag).toBe(`${FX}.stacksDormant {"count":"2"}`);
	});

	it('gives an effect with an Escape DC an Escape button at the end of the row', () => {
		const hero = effectsHero();
		hero.effects.push(effectLike({ id: 'grab', name: 'Bound', escape: { dc: 13 } }));

		const row = rowOf(heroEffectsTab(hero, effectsContext()), 'effect-grab');

		expect(row.escape).toEqual({
			label: 'NIMBLE.escape.button {"dc":"13"}',
			ariaLabel: 'NIMBLE.escape.label {"name":"Bound","dc":"13"}',
			intent: { kind: 'escape', effectId: 'grab' },
		});
	});

	it('removes a passive effect of the hero after a question, and names the item of an item effect', () => {
		const view = heroEffectsTab(effectsHero(), effectsContext());

		expect(rowOf(view, 'effect-blessing').use).toMatchObject({
			kind: 'ask',
			ask: { intent: { kind: 'removeEffect', effectId: 'blessing', itemId: null } },
		});
		const armor = rowOf(view, 'effect-armorEffect');
		expect(armor.use).toBeNull();
		expect(armor.summary).toBe(`${FX}.fromItem {"name":"Leather Armor"}`);
		expect(armor.edit).toEqual({ kind: 'openItem', itemId: 'leather' });
	});

	it('gives each condition of the system a toggle that any owner can use', () => {
		const view = heroEffectsTab(effectsHero(), effectsContext());

		expect(view.conditions).toEqual({
			label: `${FX}.allConditions`,
			options: [
				{
					id: 'dazed',
					name: 'Dazed',
					img: 'icons/conditions/dazed.svg',
					on: true,
					intent: { kind: 'setCondition', conditionId: 'dazed', active: false },
				},
				{
					id: 'prone',
					name: 'Prone',
					img: 'icons/conditions/prone.svg',
					on: false,
					intent: { kind: 'setCondition', conditionId: 'prone', active: true },
				},
			],
			other: { label: `${FX}.otherConditions`, options: [] },
		});
	});

	it('leaves out the states that the system sets, and gives the other conditions their own set', () => {
		const condition = (id: string) => conditionLike({ id, name: id });
		const view = heroEffectsTab(
			effectsHero(),
			effectsContext({
				conditions: ['bloodied', 'charged', 'concentration', 'dazed', 'dead', 'dying']
					.map(condition)
					.concat(['lastStand', 'marked', 'wounded'].map(condition)),
			}),
		);

		expect(view.conditions.options.map((option) => option.id)).toEqual(['dazed']);
		expect(view.conditions.other.options.map((option) => option.id)).toEqual(['charged', 'marked']);
	});

	describe('while transformed', () => {
		const transformed = () => {
			const hero = effectsHero({ form: { id: 'owlForm', name: 'Owl', canEnd: true } });
			hero.items = hero.items.map((item) =>
				['leather', 'rage'].includes(item.id) ? { ...item, unusable: true } : item,
			);
			return hero;
		};

		it('moves the passive effect of an Unusable item to a group at the bottom; an applied effect stays', () => {
			const view = heroEffectsTab(transformed(), effectsContext());

			expect(layout(view)).toEqual([
				[`${FX}.active`, '2', ['Bless', 'Rage']],
				['NIMBLE.actorSheet.hero.effects.conditionsOn', '1', ['Dazed']],
				[`${FX}.passive`, '1', ['Old Blessing']],
			]);
			expect(view.unusable).toMatchObject({
				id: 'unusable-effects-owlForm',
				note: 'NIMBLE.actorSheet.shared.unusable.one.effects',
			});
			expect(view.unusable?.rows).toMatchObject([
				{ name: 'Armor', use: null, edit: { kind: 'openItem', itemId: 'leather' } },
			]);
		});

		it('has no group after the Form', () => {
			const view = heroEffectsTab(effectsHero(), effectsContext());

			expect(view.unusable).toBe(null);
			expect(layout(view)[2]).toEqual([`${FX}.passive`, '2', ['Armor', 'Old Blessing']]);
		});
	});
});
