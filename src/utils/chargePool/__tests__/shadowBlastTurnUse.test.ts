import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { heroWithItem } from '../../../../tests/fixtures/chargeHero.js';
import { readItem } from '../../../../tests/fixtures/packContent.js';
import { consumeOnResolvedItemUse, validateItemChargeConsumption } from '../chargePoolConsume.js';
import { getPoolsForItem } from '../chargePoolSync.js';
import { freeUseOf } from '../refuseChargeCosts.js';

const SHADOW_BLAST = readItem('packs/spells/core/necrotic/shadow-blast.json');
const VENGEFUL_BLAST = readItem(
	'packs/classFeatures/core/shadowmancer/greater-invocations/vengeful-blast.json',
);
const game = (globalThis as unknown as { game: Record<string, unknown> }).game;

const turn = (index: number) => {
	game.combat = { id: 'c1', started: true, round: 1, turn: index };
};

const shadowmancer = () =>
	heroWithItem({ name: SHADOW_BLAST.name, type: 'spell', rules: SHADOW_BLAST.system.rules });

/** Cast the spell as a use does: the check, then the spend. */
async function cast(item: Item, use: Record<string, unknown> = {}) {
	const check = validateItemChargeConsumption(item, freeUseOf(use));
	return check.ok ? consumeOnResolvedItemUse(item, freeUseOf(use)) : check;
}

const castByVengefulBlast = (item: Item) =>
	cast(item, { free: { of: VENGEFUL_BLAST.system.rules[0].freeOf } });

const usedThisTurn = { ok: false, failure: { code: 'usedThisTurn' } };

describe('Shadow Blast is 1/turn', () => {
	let saved: Record<string, unknown>;

	beforeEach(() => {
		saved = { combat: game.combat };
		turn(0);
	});

	afterEach(() => {
		Object.assign(game, saved);
	});

	it('refuses a second cast in the same turn, and casts again on the next turn', async () => {
		const { item } = shadowmancer();

		expect((await cast(item)).ok).toBe(true);
		expect(await cast(item)).toMatchObject(usedThisTurn);

		turn(1);
		expect((await cast(item)).ok).toBe(true);
	});

	it('has no limit outside combat', async () => {
		game.combat = null;
		const { item } = shadowmancer();

		for (let count = 1; count <= 20; count++) {
			expect((await cast(item)).ok, `cast ${count}`).toBe(true);
		}
	});

	it('is cast by Vengeful Blast after the normal cast of the turn', async () => {
		const { item } = shadowmancer();
		await cast(item);

		expect((await castByVengefulBlast(item)).ok).toBe(true);
	});

	it('keeps the normal cast of the turn after a cast by Vengeful Blast', async () => {
		const { item } = shadowmancer();
		await castByVengefulBlast(item);

		expect((await cast(item)).ok).toBe(true);
		expect(await cast(item)).toMatchObject(usedThisTurn);
	});

	it('shows no pool on the sheet and gives the card no charge record', async () => {
		const { actor, item } = shadowmancer();

		expect(getPoolsForItem(actor, 'item')).toEqual([]);
		expect((await cast(item)).consumption).toEqual([]);
	});
});
