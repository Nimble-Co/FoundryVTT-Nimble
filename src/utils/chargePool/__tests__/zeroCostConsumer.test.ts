import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { heroWithItem } from '../../../../tests/fixtures/chargeHero.js';
import { consumeOnResolvedItemUse, validateItemChargeConsumption } from '../chargePoolConsume.js';
import { buildEffectiveChargePoolMap } from '../helpers.js';
import type { CharacterActorLike } from '../types.js';

const game = (globalThis as unknown as { game: Record<string, unknown> }).game;

const consumer = (cost: string, fields: Record<string, unknown> = {}) => ({
	type: 'chargeConsumer',
	id: `cost-${cost}`,
	poolIdentifier: 'focus',
	poolScope: 'item',
	costMode: 'fixed',
	cost,
	...fields,
});

/** A hero whose item has a pool of 3 charges with 2 left, and these rules. */
function heroWith(rules: Record<string, unknown>[], recoveries: Record<string, unknown>[] = []) {
	const pool = { type: 'chargePool', id: 'pool', identifier: 'focus', scope: 'item', max: '3' };
	const hero = heroWithItem({
		name: 'Focus',
		type: 'feature',
		rules: [{ ...pool, recoveries }, ...rules],
		rollData: { wounds: 0 },
	});
	foundry.utils.setProperty(hero.item, 'flags.nimble.chargePools', {
		focus: { current: 2, max: 3, seeded: true, recoveries },
	});
	const charges = () =>
		buildEffectiveChargePoolMap(hero.actor as unknown as CharacterActorLike).focus.current;
	return { ...hero, charges };
}

describe('a charge consumer with a cost of 0', () => {
	let saved: Record<string, unknown>;

	beforeEach(() => {
		saved = { combat: game.combat };
		game.combat = { id: 'c1', started: true, round: 1, turn: 0 };
	});

	afterEach(() => {
		Object.assign(game, saved);
	});

	it.each([
		['0', '0'],
		['a formula that comes to 0', '@wounds'],
	])('gives the card no charge record and still uses the 1/turn use: %s', async (_name, cost) => {
		const { item, charges } = heroWith([consumer(cost, { oncePerTurn: true })]);

		const used = await consumeOnResolvedItemUse(item);

		expect(used).toEqual({ ok: true, consumption: [] });
		expect(charges()).toBe(2);
		expect(validateItemChargeConsumption(item).failure?.code).toBe('usedThisTurn');
	});

	it('does not hide the spend of another consumer on the same pool', async () => {
		const { item, charges } = heroWith([consumer('0'), consumer('1')]);

		const used = await consumeOnResolvedItemUse(item);

		expect(used.consumption).toEqual([
			expect.objectContaining({ previousValue: 2, currentValue: 1, change: -1 }),
		]);
		expect(charges()).toBe(1);
	});

	it('still shows a recovery of the pool from the same use', async () => {
		const { item, charges } = heroWith(
			[consumer('0')],
			[{ trigger: 'onHit', mode: 'add', value: '1' }],
		);

		const used = await consumeOnResolvedItemUse(item);

		expect(used.consumption).toEqual([
			expect.objectContaining({
				change: 0,
				recovery: { trigger: 'onHit', previousValue: 2, newValue: 3 },
			}),
		]);
		expect(charges()).toBe(3);
	});

	it('does not stop a recovery that needs the pool not to be spent', async () => {
		const { item, charges } = heroWith(
			[consumer('0')],
			[{ trigger: 'onHit', mode: 'add', value: '1', notWhenSpent: true }],
		);

		await consumeOnResolvedItemUse(item);

		expect(charges()).toBe(3);
	});
});
