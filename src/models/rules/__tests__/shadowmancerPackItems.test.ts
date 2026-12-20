import { describe, expect, it } from 'vitest';
import { type Json, packRuleFailures, readItem } from '../../../../tests/fixtures/packContent.js';
import { AbilityBonusRule } from '../abilityBonus.js';
import { MaxHitDiceRule } from '../maxHitDice.js';
import { SituationalRollModeRule } from '../situationalRollMode.js';

const SHADOWMANCER = 'packs/classFeatures/core/shadowmancer';
const DEVOTED_ACOLYTE = `${SHADOWMANCER}/lesser-invocations/devoted-acolyte.json`;
const FIENDISH_BOON = `${SHADOWMANCER}/greater-invocations/fiendish-boon.json`;
const SHADOW_BLAST = 'packs/spells/core/necrotic/shadow-blast.json';

type RuleClass = new (data: never, options: never) => object;

/** The one shipped rule of this type on the item, made as the real rule class, owned by `actor`. */
function shippedRule<T>(item: Json, type: string, ruleClass: RuleClass, actor: object = {}): T {
	const rules = rulesNamed(item, type);
	expect(rules).toHaveLength(1);
	const owner = { isEmbedded: true, actor, name: item.name, uuid: 'Item.x', getDomain: () => [] };
	const rule = new ruleClass(rules[0] as never, { parent: owner, strict: false } as never);
	// The mock DataModel does not assign source data onto the instance.
	Object.assign(rule, rules[0], { predicate: { size: 0 } });
	Object.defineProperty(rule, 'parent', { get: () => owner, configurable: true });
	Object.defineProperty(rule, 'actor', { get: () => actor, configurable: true });
	return rule as T;
}

function rulesNamed(item: Json, type: string): Json[] {
	return (item.system.rules as Json[]).filter((rule) => rule.type === type);
}

describe('Devoted Acolyte pack item', () => {
	const item = readItem(DEVOTED_ACOLYTE);

	it('has only valid rules', async () => {
		expect(await packRuleFailures(item)).toEqual([]);
	});

	it('offers advantage on Lore checks, which the player ticks', () => {
		const [data] = rulesNamed(item, 'situationalRollMode');
		const rule = shippedRule<SituationalRollModeRule>(
			item,
			'situationalRollMode',
			SituationalRollModeRule as never,
		);

		expect(rule.offersAdjustment()).toBe(true);
		expect(data.value).toBe(1);
		expect(rule.matchesRoll('skillCheck', 'lore')).toBe(true);
		expect(rule.matchesRoll('skillCheck', 'arcana')).toBe(false);
		expect(rule.matchesRoll('abilityCheck', 'intelligence')).toBe(false);
	});

	it('adds no language rule: the player ticks the 2 languages', () => {
		expect(rulesNamed(item, 'grantProficiency')).toEqual([]);
	});
});

describe('Fiendish Boon pack item', () => {
	const item = readItem(FIENDISH_BOON);

	it('has only valid rules', async () => {
		expect(await packRuleFailures(item)).toEqual([]);
	});

	it('gives +1 INT, and its label says the player can point it at DEX', () => {
		const actor = {
			type: 'character',
			system: { abilities: { intelligence: { bonus: 0 }, dexterity: { bonus: 0 } } },
			getRollData: () => ({}),
			getDomain: () => [],
		};
		const [data] = rulesNamed(item, 'abilityBonus');
		const rule = shippedRule<AbilityBonusRule>(
			item,
			'abilityBonus',
			AbilityBonusRule as never,
			actor,
		);

		rule.prePrepareData();

		expect(actor.system.abilities.intelligence.bonus).toBe(1);
		expect(actor.system.abilities.dexterity.bonus).toBe(0);
		expect(data.label).toMatch(/DEX/);
	});

	it('gives 1 fewer max Hit Dice of the class die', () => {
		const actor = {
			type: 'character',
			items: [{ type: 'class', system: { hitDieSize: 6 } }],
			system: { attributes: { hitDice: {} as Record<string, { bonus?: number }> } },
			getRollData: () => ({}),
			getDomain: () => [],
		};
		const rule = shippedRule<MaxHitDiceRule>(item, 'maxHitDice', MaxHitDiceRule as never, actor);

		rule.prePrepareData();

		expect(actor.system.attributes.hitDice['6']?.bonus).toBe(-1);
	});
});

describe('Shadow Blast pack item', () => {
	const item = readItem(SHADOW_BLAST);

	it('has only valid rules', async () => {
		expect(await packRuleFailures(item)).toEqual([]);
	});

	it('is 1/turn and costs no charge, with a pool that the sheet does not show', () => {
		expect(item.system.rules).toEqual([
			expect.objectContaining({
				type: 'chargePool',
				identifier: 'shadow-blast-turn',
				scope: 'item',
				max: '1',
				initial: 'max',
				hidden: true,
				showAsResource: false,
				recoveries: [],
			}),
			expect.objectContaining({
				type: 'chargeConsumer',
				poolIdentifier: 'shadow-blast-turn',
				poolScope: 'item',
				costMode: 'fixed',
				cost: '0',
				oncePerTurn: true,
				spentOn: 'use',
			}),
		]);
	});
});

describe('Shadowmancer pack names and costs', () => {
	it('Summon Shadow costs 1 action, with no other cost text', () => {
		const spell = readItem('packs/spells/core/necrotic/summon-shadow.json');
		expect(spell.system.activation.cost).toMatchObject({
			type: 'action',
			quantity: 1,
			details: '',
		});
	});

	it('Greedy Pact has the name the book prints', () => {
		expect(readItem(`${SHADOWMANCER}/shadowmancer-progression/greedy-pact.json`).name).toBe(
			'Greedy Pact',
		);
	});
});
