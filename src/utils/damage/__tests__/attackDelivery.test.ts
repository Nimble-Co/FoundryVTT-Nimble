import { describe, expect, it } from 'vitest';
import {
	attackSourceOf,
	deliveryOfAttack,
	deliveryOfCard,
	matchesAttackDelivery,
} from '../attackDelivery.js';

describe('deliveryOfAttack', () => {
	const hero = { type: 'character' };
	const attack = (attackType: string | null | undefined, extra: Record<string, unknown> = {}) => ({
		targets: { attackType },
		...extra,
	});
	const area = { acquireTargetsFromTemplate: true, template: { shape: 'cone' } };

	it('maps the two attack types to their delivery channels', () => {
		expect(deliveryOfAttack(attack('reach'), hero, null)).toBe('melee');
		expect(deliveryOfAttack(attack('range'), hero, null)).toBe('ranged');
		expect(deliveryOfAttack(attack('range'), { type: 'npc' }, null)).toBe('ranged');
	});

	it('gives no delivery to a hero activation with no attack type', () => {
		expect(deliveryOfAttack(attack(''), hero, null)).toBeNull();
		expect(deliveryOfAttack(attack(undefined), hero, null)).toBeNull();
		expect(deliveryOfAttack(null, null, null)).toBeNull();
		expect(deliveryOfAttack(attack('melee'), hero, null)).toBeNull();
	});

	it('makes a monster attack with no attack type melee (Reach 1)', () => {
		for (const type of ['npc', 'minion', 'soloMonster']) {
			expect(deliveryOfAttack(attack(''), { type }, null)).toBe('melee');
			expect(deliveryOfAttack({}, { type }, null)).toBe('melee');
		}
	});

	it('makes an attack with a monster ability and no attack type melee, whoever uses it', () => {
		const ability = { type: 'monsterFeature' };
		for (const type of ['character', 'npc', 'minion', 'soloMonster']) {
			expect(deliveryOfAttack(attack(''), { type }, ability)).toBe('melee');
			expect(deliveryOfAttack(attack('range'), { type }, ability)).toBe('ranged');
			expect(deliveryOfAttack(attack('', area), { type }, ability)).toBeNull();
		}
		for (const type of ['feature', 'object', 'spell']) {
			expect(deliveryOfAttack(attack(''), hero, { type })).toBeNull();
		}
	});

	it('gives no delivery to a monster area attack with no attack type', () => {
		expect(deliveryOfAttack(attack('', area), { type: 'soloMonster' }, null)).toBeNull();
	});

	it('keeps the melee default when only a stale template shape is left', () => {
		const stale = { acquireTargetsFromTemplate: false, template: { shape: 'cone' } };
		expect(deliveryOfAttack(attack('', stale), { type: 'npc' }, null)).toBe('melee');
	});

	it('keeps the attack type of an area attack that has one', () => {
		expect(deliveryOfAttack(attack('reach', area), { type: 'npc' }, null)).toBe('melee');
	});
});

describe('deliveryOfCard', () => {
	const hero = { type: 'character' };
	const untyped = { targets: { attackType: '' } };

	it('reads the card of a monster ability as a monster attack, whoever used it', () => {
		const card = { activation: untyped, featureType: 'monsterFeature' };
		expect(deliveryOfCard(card, hero)).toBe('melee');
		expect(deliveryOfCard(card, null)).toBe('melee');
	});

	it('reads the user of another card', () => {
		expect(deliveryOfCard({ activation: untyped, featureType: 'feature' }, hero)).toBeNull();
		expect(deliveryOfCard({ activation: untyped }, { type: 'npc' })).toBe('melee');
		expect(deliveryOfCard({ activation: untyped }, hero)).toBeNull();
		expect(deliveryOfCard(null, hero)).toBeNull();
	});

	it('reads the attack type of the card first', () => {
		const ranged = { targets: { attackType: 'range' } };
		expect(deliveryOfCard({ activation: ranged, featureType: 'monsterFeature' }, hero)).toBe(
			'ranged',
		);
	});
});

describe('matchesAttackDelivery', () => {
	it('treats an absent filter as unrestricted', () => {
		expect(matchesAttackDelivery(null, 'melee')).toBe(true);
		expect(matchesAttackDelivery(undefined, 'ranged')).toBe(true);
		expect(matchesAttackDelivery('any', null)).toBe(true);
	});

	it('requires an exact match when the filter is set', () => {
		expect(matchesAttackDelivery('melee', 'melee')).toBe(true);
		expect(matchesAttackDelivery('melee', 'ranged')).toBe(false);
		expect(matchesAttackDelivery('ranged', 'ranged')).toBe(true);
		expect(matchesAttackDelivery('ranged', 'melee')).toBe(false);
	});

	it('fails a set filter against an activation with no delivery', () => {
		expect(matchesAttackDelivery('melee', null)).toBe(false);
		expect(matchesAttackDelivery('ranged', null)).toBe(false);
	});
});

describe('attackSourceOf', () => {
	const weapon = { type: 'object', system: { objectType: 'weapon' } };

	it('makes an attack with a weapon item, or with a chosen weapon, a weapon attack', () => {
		expect(attackSourceOf(weapon)).toBe('weapon');
		expect(attackSourceOf({ type: 'feature' }, 'Actor.a.Item.sword')).toBe('weapon');
		expect(attackSourceOf({ type: 'feature' }, 'unarmedStrike')).toBe('weapon');
	});

	it('makes an attack with a spell a spell attack', () => {
		expect(attackSourceOf({ type: 'spell' })).toBe('spell');
	});

	it('gives no source to a feature attack with no weapon, or to an object that is not a weapon', () => {
		expect(attackSourceOf({ type: 'feature' })).toBeNull();
		expect(attackSourceOf({ type: 'object', system: { objectType: 'armor' } })).toBeNull();
		expect(attackSourceOf(null)).toBeNull();
	});
});
