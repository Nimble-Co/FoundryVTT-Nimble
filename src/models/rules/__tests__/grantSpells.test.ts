import { describe, expect, it } from 'vitest';
import { isFieldShown } from '../../../view/rulesBuilder/components/isFieldShown.js';
import { GrantSpellsRule } from '../grantSpells.js';

interface RuleSetup {
	itemType?: string;
	objectType?: string;
	mode?: string;
	disabled?: boolean;
	embedded?: boolean;
	predicatePasses?: boolean;
}

function grantRule({
	itemType = 'object',
	objectType = 'shield',
	mode = 'auto',
	disabled = false,
	embedded = true,
	predicatePasses = true,
}: RuleSetup = {}) {
	const actor = { system: {}, getDomain: () => new Set<string>() };
	const item = {
		type: itemType,
		system: { objectType },
		isEmbedded: embedded,
		actor,
		name: 'Shield of Light',
		uuid: 'Actor.hero.Item.shield',
		getDomain: () => new Set<string>(),
	};
	const rule = new GrantSpellsRule({ type: 'grantSpells', id: 'grant' } as never, {
		parent: item as never,
		strict: false,
	});
	Object.assign(rule, { mode, disabled, uuids: ['Compendium.nimble.spells.Item.light'] });
	Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
	Object.defineProperty(rule, 'predicate', {
		get: () => ({ size: 1, test: () => predicatePasses }),
		configurable: true,
	});
	return rule;
}

describe('GrantSpellsRule', () => {
	describe('schema', () => {
		it('defines the expected fields', () => {
			const schema = GrantSpellsRule.defineSchema();
			expect(schema).toHaveProperty('type');
			expect(schema).toHaveProperty('schools');
			expect(schema).toHaveProperty('tiers');
			expect(schema).toHaveProperty('utilityOnly');
			expect(schema).toHaveProperty('uuids');
			expect(schema).toHaveProperty('mode');
			expect(schema).toHaveProperty('count');
		});

		it('declares choices on schools array (with `known` sentinel)', () => {
			const schema = GrantSpellsRule.defineSchema();
			const schoolsArray = schema.schools as unknown as { element: { choices: () => string[] } };
			const choices = schoolsArray.element.choices();
			expect(choices).toContain('known');
			expect(choices).toContain('fire');
		});

		it('declares the closed mode choice set', () => {
			const schema = GrantSpellsRule.defineSchema();
			const mode = schema.mode as unknown as { choices: string[] };
			expect(mode.choices).toEqual(['auto', 'selectSchool', 'selectSpell']);
		});
	});

	describe('grant settings', () => {
		const fieldOf = (name: string) =>
			GrantSpellsRule.defineSchema()[name as keyof GrantSpellsRule.Schema] as unknown as {
				initial: unknown;
				nullable?: boolean;
				min?: number;
				max?: number;
				choices?: Record<string, string>;
			};

		it('casts at the normal tier unless a fixed tier from 1 to 9 is set', () => {
			const castTier = fieldOf('castTier');
			expect(castTier.initial).toBeNull();
			expect(castTier.nullable).toBe(true);
			expect([castTier.min, castTier.max]).toEqual([1, 9]);
		});

		it('costs the normal mana unless set to none', () => {
			const mana = fieldOf('mana');
			expect(mana.initial).toBe('normal');
			expect(Object.keys(mana.choices ?? {})).toEqual(['normal', 'none']);
		});

		it.each(['castTier', 'mana', 'unlockedTier', 'castActions', 'wandCheck'])(
			'shows %s only in the auto mode, where a grant gives Granted Spells',
			(name) => {
				const field = GrantSpellsRule.defineSchema()[
					name as keyof GrantSpellsRule.Schema
				] as unknown as foundry.data.fields.DataField.Any;
				expect(isFieldShown(field, { mode: 'auto' })).toBe(true);
				expect(isFieldShown(field, { mode: 'selectSchool' })).toBe(false);
				expect(isFieldShown(field, { mode: 'selectSpell' })).toBe(false);
			},
		);

		it('keeps the normal unlocked tier limit unless set to ignore', () => {
			const unlockedTier = fieldOf('unlockedTier');
			expect(unlockedTier.initial).toBe('normal');
			expect(Object.keys(unlockedTier.choices ?? {})).toEqual(['normal', 'ignore']);
		});

		it('asks for no wand check unless it is turned on', () => {
			expect(fieldOf('wandCheck').initial).toBe(false);
		});

		it("casts with the spell's own actions unless a number of actions is set", () => {
			const castActions = fieldOf('castActions');
			expect(castActions.initial).toBeNull();
			expect(castActions.nullable).toBe(true);
			expect(castActions.min).toBe(0);
		});
	});

	describe('class metadata', () => {
		it('exposes the picker group and i18n description key', () => {
			expect(GrantSpellsRule.group).toBe('grants');
			expect(GrantSpellsRule.description).toBe('NIMBLE.rules.grantSpells.description');
		});
	});

	describe('the grant on the hero', () => {
		it('an equipped shield grants its spells', () => {
			expect(grantRule().grantsNow).toBe(true);
		});

		it('an unequipped shield, whose rules are off, grants nothing', () => {
			expect(grantRule({ disabled: true }).grantsNow).toBe(false);
		});

		it.each(['weapon', 'armor'])('an unequipped %s grants nothing', (objectType) => {
			expect(grantRule({ objectType, disabled: true }).grantsNow).toBe(false);
		});

		it('a misc object grants while the hero has it', () => {
			expect(grantRule({ objectType: 'misc' }).grantsNow).toBe(true);
		});

		it('a misc object whose grant the GM turns off grants nothing', () => {
			expect(grantRule({ objectType: 'misc', disabled: true }).grantsNow).toBe(false);
		});

		it('an item that is not on an actor grants nothing', () => {
			expect(grantRule({ embedded: false }).grantsNow).toBe(false);
		});

		it('a grant whose condition fails grants nothing', () => {
			expect(grantRule({ predicatePasses: false }).grantsNow).toBe(false);
		});

		it.each(['selectSchool', 'selectSpell'])('a %s pick on an object grants nothing', (mode) => {
			expect(grantRule({ mode }).grantsNow).toBe(false);
		});

		it.each(['feature', 'background'])(
			'a grant on a %s is left to the creation and level-up windows',
			(itemType) => {
				expect(grantRule({ itemType }).grantsNow).toBe(false);
			},
		);

		it.each(['class', 'subclass', 'boon', 'ancestry', 'monsterFeature'])(
			'a grant on a %s grants',
			(itemType) => {
				expect(grantRule({ itemType }).grantsNow).toBe(true);
			},
		);
	});
});
