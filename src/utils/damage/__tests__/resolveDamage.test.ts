import { describe, expect, it } from 'vitest';
import { type DamagePacket, resolveDamageForActor } from '../resolveDamage.js';

function creature(
	attributes: Record<string, unknown> = {},
	damageReductions: object[] = [],
): Actor.Implementation {
	return {
		system: { attributes: { armor: 'none', ...attributes }, damageReductions },
		effects: [],
	} as unknown as Actor.Implementation;
}

/** 2d6 (4 and 5) + 3 = 12: 9 from dice, 3 from a modifier. */
const roll = {
	class: 'DamageRoll',
	formula: '2d6 + 3',
	total: 12,
	terms: [
		{
			number: 2,
			faces: 6,
			results: [
				{ result: 4, active: true },
				{ result: 5, active: true },
			],
		},
		{ operator: '+' },
		{ number: 3 },
	],
};

function rolled(options: DamagePacket['options'] = {}): DamagePacket {
	return { value: 12, options: { outcome: 'fullDamage', roll: roll as never, ...options } };
}

const flat = (value: number, damageType?: string): DamagePacket => ({
	value,
	options: { damageType },
});

describe('resolveDamageForActor', () => {
	it('deals the whole roll to an unarmored creature', () => {
		expect(resolveDamageForActor(creature(), [rolled()]).total).toBe(12);
	});

	it('counts only the dice against medium armor', () => {
		expect(resolveDamageForActor(creature({ armor: 'medium' }), [rolled()]).total).toBe(9);
	});

	it('halves the dice, rounded up, against heavy armor', () => {
		expect(resolveDamageForActor(creature({ armor: 'heavy' }), [rolled()]).total).toBe(5);
	});

	it('deals the whole roll through armor on a crit', () => {
		const crit = rolled({ attackIsCritical: true });
		expect(resolveDamageForActor(creature({ armor: 'heavy' }), [crit]).total).toBe(12);
	});

	it('stops damage of a type the creature is immune to, and only that type', () => {
		const immune = creature({ damageImmunities: ['fire'] });
		const resolved = resolveDamageForActor(immune, [flat(6, 'fire'), flat(4, 'cold')]);
		expect(resolved.total).toBe(4);
		expect(resolved.components.map((part) => part.adjustedDamage)).toEqual([0, 4]);
	});

	it('halves damage of a type the creature resists, rounded up', () => {
		expect(
			resolveDamageForActor(creature({ damageResistances: ['fire'] }), [flat(7, 'fire')]).total,
		).toBe(4);
	});

	it('spends a flat reduction once for the whole attack, across its packets', () => {
		const warded = creature({}, [{ mode: 'flat', value: 5, damageTypes: [] }]);
		const resolved = resolveDamageForActor(warded, [flat(3, 'fire'), flat(4, 'cold')]);
		expect(resolved.components.map((part) => part.adjustedDamage)).toEqual([0, 2]);
		expect(resolved.total).toBe(2);
	});

	it('spends a banked reduction across the packets of the attack', () => {
		const resolved = resolveDamageForActor(creature(), [flat(3), flat(4)], { availableBank: 5 });
		expect(resolved.components.map((part) => part.adjustedDamage)).toEqual([0, 2]);
		expect(resolved.consumedBank).toBe(true);
	});

	it('keeps a banked reduction when the attack deals nothing', () => {
		const immune = creature({ damageImmunities: ['fire'] });
		const resolved = resolveDamageForActor(immune, [flat(6, 'fire')], { availableBank: 5 });
		expect(resolved.total).toBe(0);
		expect(resolved.consumedBank).toBe(false);
	});

	it('takes a Defend off the attack, but not off damage that ignores armor', () => {
		expect(resolveDamageForActor(creature(), [flat(10)], { defend: 4 }).total).toBe(6);
		const piercing: DamagePacket = { value: 10, options: { ignoreArmor: true } };
		expect(resolveDamageForActor(creature(), [piercing], { defend: 4 }).total).toBe(10);
	});

	it('halves the damage, rounded up, for a Defend that halves', () => {
		expect(resolveDamageForActor(creature(), [flat(9)], { defend: { halve: true } }).total).toBe(5);
	});
});
