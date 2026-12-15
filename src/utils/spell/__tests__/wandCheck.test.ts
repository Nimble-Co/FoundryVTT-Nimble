import { describe, expect, it } from 'vitest';
import { wandCheckOf } from '../wandCheck.js';

type Grant = { wandCheck?: boolean; castTier?: number | null };

function wand(grant: Grant = {}) {
	return {
		id: 'wand',
		rules: new Map([
			[
				'grant',
				{
					type: 'grantSpells',
					castTier: null,
					mana: 'none',
					unlockedTier: 'ignore',
					wandCheck: false,
					...grant,
				},
			],
		]),
	};
}

function hero(grant: Grant = {}, weapons: string[] = []) {
	return {
		type: 'character',
		system: {
			proficiencies: { weapons },
			resources: { highestUnlockedSpellTier: 0 },
		},
		items: { contents: [wand(grant)] },
	};
}

function wandSpell(tier: number) {
	return {
		system: { tier, scaling: { mode: 'upcast' } },
		flags: { nimble: { grantedSpell: { item: 'wand', rule: 'grant' } } },
	};
}

describe('the wand check of a Granted Spell', () => {
	it('is not asked when the grant leaves the setting off', () => {
		expect(wandCheckOf(hero(), wandSpell(3))).toBeNull();
	});

	it('asks a hero without the Wands proficiency for a DC 10 + tier Arcana check', () => {
		expect(wandCheckOf(hero({ wandCheck: true }), wandSpell(3))).toEqual({ dc: 13 });
	});

	it('asks DC 10 for a cantrip', () => {
		expect(wandCheckOf(hero({ wandCheck: true }), wandSpell(0))).toEqual({ dc: 10 });
	});

	it('reads the tier the grant always casts at', () => {
		expect(wandCheckOf(hero({ wandCheck: true, castTier: 5 }), wandSpell(3))).toEqual({ dc: 15 });
	});

	it('is not asked of a hero with the Wands proficiency', () => {
		expect(wandCheckOf(hero({ wandCheck: true }, ['Blades', 'Wands']), wandSpell(3))).toBeNull();
	});

	it('reads the Wands proficiency in any case, as an attack reads a weapon proficiency', () => {
		expect(wandCheckOf(hero({ wandCheck: true }, ['wands ']), wandSpell(3))).toBeNull();
	});

	it('is not asked for a spell that no grant gave', () => {
		expect(wandCheckOf(hero({ wandCheck: true }), { system: { tier: 3 } })).toBeNull();
	});
});
