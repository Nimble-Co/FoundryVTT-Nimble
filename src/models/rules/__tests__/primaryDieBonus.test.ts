import { describe, expect, it } from 'vitest';
import { Predicate } from '../../../etc/Predicate.js';
import { PrimaryDieBonusRule } from '../primaryDieBonus.js';

function makeRule(
	config: Record<string, unknown> = {},
	options: { isEmbedded?: boolean; tags?: string[] } = {},
) {
	const actor = {
		uuid: 'Actor.hero',
		getDomain: () => new Set<string>(options.tags ?? []),
		getFlag: () => undefined,
		getRollData: () => ({ level: 3 }),
	};
	const item = {
		isEmbedded: options.isEmbedded ?? true,
		actor,
		name: 'Unerring Judgment',
		uuid: 'Actor.hero.Item.judgment',
		getDomain: () => new Set<string>(),
	};
	const rule = new PrimaryDieBonusRule({ type: 'primaryDieBonus' } as never, {
		parent: item as unknown as foundry.abstract.DataModel.Any,
		strict: false,
	});
	Object.assign(rule, {
		disabled: false,
		value: '1',
		attackDelivery: 'any',
		otherCreature: new Predicate({}),
		predicate: new Predicate({}),
		...config,
	});
	Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
	return rule;
}

const ogre = (...tags: string[]) => ({ uuid: 'Actor.ogre', getTargetDomain: () => new Set(tags) });

describe('PrimaryDieBonusRule', () => {
	it('defines its fields with their defaults', () => {
		const schema = PrimaryDieBonusRule.defineSchema() as unknown as Record<
			string,
			{ initial?: unknown }
		>;
		expect(schema.value?.initial).toBe('1');
		expect(schema.attackDelivery?.initial).toBe('any');
		expect(schema.otherCreature).toBeTruthy();
		expect(PrimaryDieBonusRule.group).toBe('bonuses');
	});

	it('gives its value on an attack with the delivery it names', () => {
		const rule = makeRule({ value: '2', attackDelivery: 'melee' });
		expect(rule.bonusFor({ delivery: 'melee', other: ogre() })).toBe(2);
		expect(rule.bonusFor({ delivery: 'ranged', other: ogre() })).toBe(0);
	});

	it('gives its value to an attack with no attack type only when it is for any attack', () => {
		expect(makeRule({ value: '2' }).bonusFor({ delivery: null, other: null })).toBe(2);
		expect(
			makeRule({ value: '2', attackDelivery: 'melee' }).bonusFor({ delivery: null, other: null }),
		).toBe(0);
		expect(
			makeRule({ value: '2', attackDelivery: 'ranged' }).bonusFor({ delivery: null, other: null }),
		).toBe(0);
	});

	it.each([
		['resolves a formula against the owner', '@level', 3],
		['may be negative', '-1', -1],
		['drops the fraction', '3 / 2', 1],
		['drops the fraction toward zero', '-3 / 2', -1],
	])('%s', (_name, value, bonus) => {
		expect(makeRule({ value }).bonusFor({ delivery: 'melee', other: null })).toBe(bonus);
	});

	it('gives its value only while its predicate passes', () => {
		const predicate = new Predicate({ self: 'pool:judgment' });
		const without = makeRule({ predicate });
		const withDice = makeRule({ predicate }, { tags: ['self:pool:judgment'] });

		expect(without.bonusFor({ delivery: 'melee', other: null })).toBe(0);
		expect(withDice.bonusFor({ delivery: 'melee', other: null })).toBe(1);
	});

	it('gives nothing while disabled', () => {
		expect(makeRule({ disabled: true }).bonusFor({ delivery: 'melee', other: null })).toBe(0);
	});

	it('gives nothing off an actor', () => {
		const rule = makeRule({}, { isEmbedded: false });
		expect(rule.bonusFor({ delivery: 'melee', other: null })).toBe(0);
	});

	it('tests the other creature', () => {
		const rule = makeRule({ otherCreature: new Predicate({ target: 'distracted' }) });
		expect(rule.bonusFor({ delivery: 'melee', other: ogre('target:distracted') })).toBe(1);
		expect(rule.bonusFor({ delivery: 'melee', other: ogre() })).toBe(0);
		expect(rule.bonusFor({ delivery: 'melee', other: null })).toBe(0);
	});

	it('gives its value only to attacks made through the feature it names', () => {
		const rule = makeRule({ attackOrigin: 'granting-feature' });
		expect(rule.bonusFor({ delivery: 'melee', other: null, origin: 'granting-feature' })).toBe(1);
		expect(rule.bonusFor({ delivery: 'melee', other: null, origin: 'longsword' })).toBe(0);
		expect(rule.bonusFor({ delivery: 'melee', other: null })).toBe(0);
	});

	it('gives its value to every attack when the feature is blank', () => {
		const rule = makeRule({ attackOrigin: '' });
		expect(rule.bonusFor({ delivery: 'melee', other: null, origin: 'longsword' })).toBe(1);
		expect(rule.bonusFor({ delivery: 'melee', other: null })).toBe(1);
	});
});
