import { describe, expect, it } from 'vitest';
import { spellsInTiers } from '../spellsInTiers.js';

const spell = (id: string, tier: number, flags: object = {}) => ({
	id,
	uuid: `Actor.hero.Item.${id}`,
	name: id,
	img: '',
	type: 'spell',
	flags,
	system: { tier, identifier: id },
});

const wand = (unlockedTier: 'normal' | 'ignore') => ({
	id: 'wand',
	uuid: 'Actor.hero.Item.wand',
	name: 'Wand of Fly',
	img: '',
	type: 'object',
	flags: {},
	system: {},
	rules: new Map([
		['grant', { type: 'grantSpells', castTier: null, mana: 'normal', unlockedTier }],
	]),
});

const granted = (id: string, tier: number) =>
	spell(id, tier, { nimble: { grantedSpell: { item: 'wand', rule: 'grant' } } });

const hero = (items: object[], unlocked: number | null = 2) =>
	({ items, system: { resources: { highestUnlockedSpellTier: unlocked } } }) as never;

const names = (spells: { name: string }[]) => spells.map(({ name }) => name);

describe('spellsInTiers', () => {
	it('leaves out a spell above the unlocked tier', () => {
		expect(
			names(spellsInTiers(hero([spell('ignite', 1), spell('fly', 3)]), { lowest: 0, highest: 9 })),
		).toEqual(['ignite']);
	});

	it('lists a Granted Spell above the unlocked tier when its grant ignores the unlocked tier', () => {
		const items = [wand('ignore'), granted('grantedFly', 3), spell('fly', 3)];
		expect(names(spellsInTiers(hero(items), { lowest: 0, highest: 9 }))).toEqual(['grantedFly']);
	});

	it('leaves out that Granted Spell when its grant keeps the unlocked tier', () => {
		const items = [wand('normal'), granted('grantedFly', 3)];
		expect(spellsInTiers(hero(items), { lowest: 0, highest: 9 })).toEqual([]);
	});

	it('lists a spell above the unlocked tier on a free use free of the unlocked tier', () => {
		const items = [spell('ignite', 1), spell('fly', 3)];
		expect(
			names(spellsInTiers(hero(items), { lowest: 0, highest: 9 }, { ignoresUnlockedTier: true })),
		).toEqual(['ignite', 'fly']);
	});

	it('keeps to the tier range of the free use', () => {
		const items = [wand('ignore'), granted('grantedFly', 3)];
		expect(spellsInTiers(hero(items), { lowest: 0, highest: 2 })).toEqual([]);
	});

	it('has no unlocked tier cap for a caster with no tier ladder', () => {
		expect(names(spellsInTiers(hero([spell('fly', 3)], null), { lowest: 0, highest: 9 }))).toEqual([
			'fly',
		]);
	});
});
