import { describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { monsterArmorActorTransform } from '../../../../tests/fixtures/actorTransformation.js';
import { buildTargetDomain, getActiveConditionalBonuses } from '../conditionalBonuses.js';

// getActiveConditionalBonuses drives real ConditionalBonusRule instances in production,
// but its own logic (delivery/source inference, the filter chain, the label fallback)
// only depends on the rule's public predicate methods — so lightweight fakes isolate it.
function createRule(overrides: Record<string, unknown> = {}) {
	return {
		type: 'conditionalBonus',
		id: 'rule-id',
		label: 'Quarry',
		parentDocument: { name: "Hunter's Mark", uuid: 'Item.hm1' },
		advantage: 1,
		damageType: '',
		appliesTo: vi.fn(() => true),
		matchesAttack: vi.fn(() => true),
		matchesTarget: vi.fn(() => true),
		offersAdvantage: vi.fn(() => true),
		offersDamage: vi.fn(() => false),
		resolveDamage: vi.fn(() => ({ value: null, formula: null })),
		...overrides,
	};
}

function createAttacker(rules: unknown[]) {
	return { rules, getFlag: () => ({}) };
}

/** A fake count-as-marked rule that tags the target for attacks of `delivery`. */
function countAsMarkedRule(delivery: 'melee' | 'ranged') {
	return {
		type: 'countAsMarked',
		markedTagFor: vi.fn((attack: string | null | undefined) =>
			attack === delivery ? 'target:quarry' : null,
		),
	};
}

const weaponItem = { type: 'weapon', system: { activation: { targets: { attackType: 'reach' } } } };

describe('conditionalBonuses', () => {
	describe('getActiveConditionalBonuses with doubled damage', () => {
		const damageRule = (doubleFor: unknown[]) =>
			createRule({
				doubleFor,
				offersDamage: vi.fn(() => true),
				resolveDamage: vi.fn(() => ({ value: 4, formula: null })),
			});
		const attack = (identifier: string) => ({ ...weaponItem, identifier });
		const armored = (armor: string) => ({ system: { attributes: { armor } } });

		it('doubles for an item in the list', () => {
			const rule = damageRule([{ source: 'final-takedown', onlyNoArmor: false }]);
			const [option] = getActiveConditionalBonuses(
				createAttacker([rule]),
				attack('final-takedown'),
				armored('heavy') as never,
			);
			expect(option).toMatchObject({ damageValue: 8, doubled: true });
		});

		it('does not double for another item', () => {
			const rule = damageRule([{ source: 'final-takedown', onlyNoArmor: false }]);
			const [option] = getActiveConditionalBonuses(
				createAttacker([rule]),
				attack('longbow'),
				undefined,
			);
			expect(option?.damageValue).toBe(4);
			expect(option?.doubled).toBeUndefined();
		});

		it('doubles for the weapon in the list that a feature attacks with', () => {
			const rule = damageRule([{ source: 'longbow', onlyNoArmor: false }]);
			const [option] = getActiveConditionalBonuses(
				createAttacker([rule]),
				attack('incendiary-shot'),
				undefined,
				{ identifier: 'longbow' },
			);
			expect(option).toMatchObject({ damageValue: 8, doubled: true });
		});

		it.each([
			['none', 8],
			['medium', 4],
			['heavy', 4],
		])('reads armor when the item asks: %s gives %i', (armor, damageValue) => {
			const rule = damageRule([{ source: 'vital-shot', onlyNoArmor: true }]);
			const [option] = getActiveConditionalBonuses(
				createAttacker([rule]),
				attack('vital-shot'),
				armored(armor) as never,
			);
			expect(option?.damageValue).toBe(damageValue);
		});

		it.each([
			['medium', 4],
			['none', 8],
		] as const)(
			'reads the %s monster armor that a Form gives a hero target',
			(armor, damageValue) => {
				const rule = damageRule([{ source: 'vital-shot', onlyNoArmor: true }]);
				const hero = {
					effects: [monsterArmorActorTransform(armor)],
					system: { attributes: { armor: { value: 0, components: [] } } },
				};
				const [option] = getActiveConditionalBonuses(
					createAttacker([rule]),
					attack('vital-shot'),
					hero as never,
				);
				expect(option?.damageValue).toBe(damageValue);
			},
		);
	});

	describe('getActiveConditionalBonuses — delivery/source inference', () => {
		it('maps a reach attack to melee delivery', () => {
			const rule = createRule();
			getActiveConditionalBonuses(createAttacker([rule]) as never, weaponItem, undefined);
			expect(rule.matchesAttack).toHaveBeenCalledWith('melee', 'weapon', '');
		});

		it('maps a ranged attack to ranged delivery', () => {
			const rule = createRule();
			const item = { type: 'weapon', system: { activation: { targets: { attackType: 'range' } } } };
			getActiveConditionalBonuses(createAttacker([rule]) as never, item, undefined);
			expect(rule.matchesAttack).toHaveBeenCalledWith('ranged', 'weapon', '');
		});

		it('maps an unrecognized attack type to a null delivery', () => {
			const rule = createRule();
			const item = { type: 'weapon', system: { activation: { targets: { attackType: 'other' } } } };
			getActiveConditionalBonuses(createAttacker([rule]) as never, item, undefined);
			expect(rule.matchesAttack).toHaveBeenCalledWith(null, 'weapon', '');
		});

		it('maps an attack with no attack type to melee when a monster or a monster ability makes it', () => {
			const deliveryFor = (user: string, type: string) => {
				const rule = createRule();
				const item = { type, system: { activation: { targets: { attackType: '' } } } };
				const attacker = { ...createAttacker([rule]), type: user };
				getActiveConditionalBonuses(attacker as never, item, undefined);
				return (rule.matchesAttack.mock.calls as unknown[][])[0]?.[0];
			};
			expect(deliveryFor('soloMonster', 'monsterFeature')).toBe('melee');
			expect(deliveryFor('character', 'monsterFeature')).toBe('melee');
			expect(deliveryFor('soloMonster', 'object')).toBe('melee');
			expect(deliveryFor('character', 'feature')).toBeNull();
		});

		it('infers a spell source for spell items', () => {
			const rule = createRule();
			const item = { type: 'spell', system: { activation: { targets: { attackType: 'reach' } } } };
			getActiveConditionalBonuses(createAttacker([rule]) as never, item, undefined);
			expect(rule.matchesAttack).toHaveBeenCalledWith('melee', 'spell', '');
		});
	});

	describe('getActiveConditionalBonuses — filtering', () => {
		it('returns an empty array when attacker or item is missing', () => {
			expect(getActiveConditionalBonuses(null, weaponItem, undefined)).toEqual([]);
			expect(getActiveConditionalBonuses(createAttacker([]) as never, null, undefined)).toEqual([]);
		});

		it('excludes rules of a different type', () => {
			const rule = createRule({ type: 'damageBonus' });
			expect(
				getActiveConditionalBonuses(createAttacker([rule]) as never, weaponItem, undefined),
			).toEqual([]);
		});

		it('excludes rules whose predicate does not apply', () => {
			const rule = createRule({ appliesTo: vi.fn(() => false) });
			expect(
				getActiveConditionalBonuses(createAttacker([rule]) as never, weaponItem, undefined),
			).toEqual([]);
		});

		it('excludes rules whose attack does not match', () => {
			const rule = createRule({ matchesAttack: vi.fn(() => false) });
			expect(
				getActiveConditionalBonuses(createAttacker([rule]) as never, weaponItem, undefined),
			).toEqual([]);
		});

		it('excludes rules whose target condition does not match', () => {
			const rule = createRule({ matchesTarget: vi.fn(() => false) });
			expect(
				getActiveConditionalBonuses(createAttacker([rule]) as never, weaponItem, undefined),
			).toEqual([]);
		});

		it('excludes rules that offer neither advantage nor damage', () => {
			const rule = createRule({
				offersAdvantage: vi.fn(() => false),
				offersDamage: vi.fn(() => false),
			});
			expect(
				getActiveConditionalBonuses(createAttacker([rule]) as never, weaponItem, undefined),
			).toEqual([]);
		});

		it('includes a matching rule as a resolved option', () => {
			const rule = createRule({
				offersDamage: vi.fn(() => true),
				damageType: 'radiant',
				resolveDamage: vi.fn(() => ({ value: 7, formula: null })),
			});
			const [option] = getActiveConditionalBonuses(
				createAttacker([rule]) as never,
				weaponItem,
				undefined,
			);
			expect(option).toEqual({
				key: 'Item.hm1:rule-id',
				label: 'Quarry',
				itemUuid: 'Item.hm1',
				advantage: 1,
				damageValue: 7,
				damageFormula: null,
				damageType: 'radiant',
				startsChosen: true,
			});
		});

		it('carries the item whose damage it is, with its type, and a bonus that starts on None', () => {
			const rule = createRule({
				advantage: 0,
				startsChosen: false,
				offersAdvantage: vi.fn(() => false),
				offersDamage: vi.fn(() => true),
				resolveDamage: vi.fn(() => ({
					value: null,
					formula: '1d6+@will',
					damageType: 'radiant',
					fromItemIdentifier: 'lifebinding-spirit',
				})),
			});
			const [option] = getActiveConditionalBonuses(
				createAttacker([rule]) as never,
				weaponItem,
				undefined,
			);
			expect(option).toMatchObject({
				damageFormula: '1d6+@will',
				damageType: 'radiant',
				fromItemIdentifier: 'lifebinding-spirit',
				startsChosen: false,
			});
		});

		it('reports advantage 0 for a damage-only bonus, not the stale advantage field', () => {
			const rule = createRule({
				advantage: 3,
				offersAdvantage: vi.fn(() => false),
				offersDamage: vi.fn(() => true),
				resolveDamage: vi.fn(() => ({ value: 4, formula: null })),
			});
			const [option] = getActiveConditionalBonuses(
				createAttacker([rule]) as never,
				weaponItem,
				undefined,
			);
			expect(option.advantage).toBe(0);
			expect(option.damageValue).toBe(4);
		});
	});

	describe('getActiveConditionalBonuses — label fallback', () => {
		it('uses the rule label when present', () => {
			const rule = createRule({ label: 'Mark of the Hunter' });
			const [option] = getActiveConditionalBonuses(
				createAttacker([rule]) as never,
				weaponItem,
				undefined,
			);
			expect(option.label).toBe('Mark of the Hunter');
		});

		it('falls back to the item name when the label is empty', () => {
			const rule = createRule({ label: '', parentDocument: { name: 'Longbow' } });
			const [option] = getActiveConditionalBonuses(
				createAttacker([rule]) as never,
				weaponItem,
				undefined,
			);
			expect(option.label).toBe('Longbow');
		});

		it('falls back to the localized rule type when label and item name are empty', () => {
			const rule = createRule({ label: '', parentDocument: undefined });
			const [option] = getActiveConditionalBonuses(
				createAttacker([rule]) as never,
				weaponItem,
				undefined,
			);
			expect(option.label).toBe('Conditional Bonus');
		});
	});

	describe('getActiveConditionalBonuses — option keys', () => {
		it('scopes the option key by the owning item uuid so same-id rules on different items stay distinct', () => {
			// Rule ids are only unique within an item, so two copies of the same feature
			// share `rule.id`; the item uuid keeps their dialog keys apart.
			const ruleA = createRule({
				id: 'hunters-mark-bonus',
				parentDocument: { name: 'A', uuid: 'Item.a' },
			});
			const ruleB = createRule({
				id: 'hunters-mark-bonus',
				parentDocument: { name: 'B', uuid: 'Item.b' },
			});
			const options = getActiveConditionalBonuses(
				createAttacker([ruleA, ruleB]) as never,
				weaponItem,
				undefined,
			);
			expect(options.map((o) => o.key)).toEqual([
				'Item.a:hunters-mark-bonus',
				'Item.b:hunters-mark-bonus',
			]);
		});
	});

	describe('getActiveConditionalBonuses with an attack origin', () => {
		const throughGranting = () =>
			createRule({
				matchesAttack: vi.fn(
					(_delivery: string, _source: string, origin?: string) => origin === 'granting-feature',
				),
			});
		const sword = { ...weaponItem, identifier: 'longsword' };

		it('offers a bonus for attacks made through a feature on an attack made through it', () => {
			const options = getActiveConditionalBonuses(
				createAttacker([throughGranting()]),
				sword,
				null,
				null,
				'granting-feature',
			);
			expect(options).toHaveLength(1);
		});

		it('does not offer it on another attack', () => {
			expect(
				getActiveConditionalBonuses(createAttacker([throughGranting()]), sword, null, null),
			).toEqual([]);
		});

		it('reads an attack with no origin given as made through its own item', () => {
			const ownItem = createRule({
				matchesAttack: vi.fn(
					(_delivery: string, _source: string, origin?: string) => origin === 'longsword',
				),
			});
			expect(getActiveConditionalBonuses(createAttacker([ownItem]), sword, null)).toHaveLength(1);
		});
	});

	describe('getActiveConditionalBonuses with a charge to spend', () => {
		function heroWith(current: number, rule: object) {
			const holder = {
				id: 'item-fit',
				name: 'Fit for Any Battlefield',
				flags: {
					[SYSTEM_ID]: { chargePools: { 'combat-dice': { current, max: 3, seeded: true } } },
				},
				rules: new Map([
					[
						'pool',
						{
							type: 'chargePool',
							id: 'pool',
							identifier: 'combat-dice',
							label: 'Combat Dice',
							scope: 'item',
							max: '3',
							dieSize: 'd8',
							initial: 'max',
							recoveries: [],
						},
					],
				]),
			};
			return {
				type: 'character',
				rules: [rule],
				items: { contents: [holder], get: () => holder },
				flags: {},
				getRollData: () => ({}),
				getFlag: () => ({}),
			};
		}
		const lunging = () =>
			createRule({
				chargePoolIdentifier: 'combat-dice',
				offersDamage: vi.fn(() => true),
				resolveDamage: vi.fn(() => ({ value: null, formula: '1d8*2' })),
			});

		it('names the charge it spends', () => {
			const [option] = getActiveConditionalBonuses(heroWith(2, lunging()), weaponItem, null);

			expect(option?.charge).toEqual({
				poolId: 'combat-dice',
				label: 'Combat Dice',
				current: 2,
				hidden: false,
			});
		});

		it('is not offered with no charge left', () => {
			expect(getActiveConditionalBonuses(heroWith(0, lunging()), weaponItem, null)).toEqual([]);
		});

		it('spends nothing when it names no pool', () => {
			const options = getActiveConditionalBonuses(heroWith(0, createRule()), weaponItem, null);

			expect(options).toHaveLength(1);
			expect(options[0].charge).toBeUndefined();
		});
	});

	describe('buildTargetDomain', () => {
		it("merges the target's own target:* tags with relational toggled-effect tags", () => {
			const attacker = {
				getFlag: () => ({
					quarry: [
						{
							actorUuid: 'Actor.t',
							tokenUuid: null,
							name: 'Goblin',
						},
					],
				}),
			};
			const target = {
				uuid: 'Actor.t',
				getTargetDomain: () => new Set(['target:bloodied']),
			};

			const domain = buildTargetDomain(attacker, target);

			expect(domain.has('target:bloodied')).toBe(true);
			expect(domain.has('target:quarry')).toBe(true);
		});

		it('returns only the toggled tags when the target exposes no getTargetDomain', () => {
			const attacker = {
				getFlag: () => ({
					quarry: [
						{
							actorUuid: 'Actor.t',
							tokenUuid: null,
							name: 'Goblin',
						},
					],
				}),
			};

			const domain = buildTargetDomain(attacker, { uuid: 'Actor.t' });

			expect([...domain]).toEqual(['target:quarry']);
		});

		it('returns an empty set when there is no attacker or target', () => {
			expect(buildTargetDomain(null, null).size).toBe(0);
		});

		it('adds the counted mark for an attack of the rule delivery', () => {
			const attacker = createAttacker([countAsMarkedRule('melee')]);

			const domain = buildTargetDomain(attacker, { uuid: 'Actor.t' }, 'melee');

			expect([...domain]).toEqual(['target:quarry']);
		});

		it('adds no counted mark for an attack of another delivery', () => {
			const attacker = createAttacker([countAsMarkedRule('melee')]);

			expect(buildTargetDomain(attacker, { uuid: 'Actor.t' }, 'ranged').size).toBe(0);
		});

		it('adds no counted mark with no target', () => {
			const attacker = createAttacker([countAsMarkedRule('melee')]);

			expect(buildTargetDomain(attacker, null, 'melee').size).toBe(0);
		});

		it('counts the mark for a conditional bonus on that target', () => {
			const bonus = createRule({
				matchesTarget: vi.fn((domain: Set<string>) => domain.has('target:quarry')),
			});
			const attacker = createAttacker([countAsMarkedRule('melee'), bonus]);

			const options = getActiveConditionalBonuses(attacker as never, weaponItem, {
				uuid: 'Actor.t',
			});

			expect(options).toHaveLength(1);
		});
	});
});
