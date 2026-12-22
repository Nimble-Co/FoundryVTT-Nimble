import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import { readItem } from '../../../../tests/fixtures/packContent.js';
import { heroWithItem, inCombat } from '../../../../tests/fixtures/pools.js';
import { Predicate } from '../../../etc/Predicate.js';
import { DefendOptionRule } from '../../../models/rules/defendOption.js';
import { payCost } from '../../cost/costLedger.js';
import { canPayUseCost } from '../../cost/useCost.js';
import { consumeOnResolvedItemUse, validateItemChargeConsumption } from '../chargePoolConsume.js';
import { refillTurnPools } from '../chargePoolRecover.js';
import { getPoolsForItem } from '../chargePoolSync.js';
import { populateChargePoolTags } from '../chargePoolTags.js';
import { buildEffectiveChargePoolMap, getChargePoolRollData } from '../helpers.js';
import { freeUseOf } from '../refuseChargeCosts.js';
import { spendRuleCharge } from '../ruleChargeGate.js';
import { spendChosenCharges } from '../spendChosenCharges.js';

const globals = globalThis as Record<string, unknown>;
const BURST = 'packs/classFeatures/core/zephyr/zephyr-progression/burst-of-speed.json';

/** A Zephyr with Burst of Speed and 3 Bursts, its flags kept as `update` writes them. */
function zephyr() {
	const data = JSON.parse(readFileSync(resolve(BURST), 'utf8'));
	const rules = (data.system.rules as Record<string, unknown>[]).map((rule) => ({
		...rule,
		appliesTo: () => true,
	})) as Record<string, unknown>[];
	const { actor, item } = heroWithItem({
		name: data.name,
		type: 'feature',
		rules,
		rollData: { dexterity: 3 },
		itemFlags: {
			[SYSTEM_ID]: { chargePools: { 'burst-of-speed': { current: 3, max: 99, seeded: true } } },
		},
	});

	const defendData = rules.find((rule) => rule.label === 'Slipstream');
	const defend = new DefendOptionRule({ type: 'defendOption' } as never, {
		parent: item as never,
		strict: false,
	});
	// The charge is left out, so the cost spends only the turn use.
	Object.assign(defend, { ...defendData, predicate: new Predicate({}), chargePoolIdentifier: '' });
	Object.defineProperty(defend, 'parent', { get: () => item, configurable: true });

	return { actor, item, defendCost: defend.optionCost };
}

describe('the 1/turn use of an item, shared with its 1/turn Defend options', () => {
	let saved: Record<string, unknown>;

	beforeEach(() => {
		const game = globals.game as Record<string, unknown>;
		saved = { combat: game.combat, settings: game.settings };
		game.combat = { id: 'c1', started: true, round: 2, turn: 1 };
		game.settings = { get: () => true };
	});

	afterEach(() => {
		const game = globals.game as Record<string, unknown>;
		game.combat = saved.combat;
		game.settings = saved.settings;
	});

	it('the Defend option and the item use the same turn use', () => {
		const { item, defendCost } = zephyr();
		expect(defendCost.turnUseKey).toBe(`${item.uuid}:oncePerTurn`);
	});

	it('after the item is used, its 1/turn Defend option cannot be used that turn', async () => {
		const { actor, item, defendCost } = zephyr();
		expect(canPayUseCost(actor as never, defendCost)).toBe(true);

		const used = await consumeOnResolvedItemUse(item as never);

		expect(used.ok).toBe(true);
		expect(used.consumption).toEqual([
			expect.objectContaining({ previousValue: 3, currentValue: 2 }),
		]);
		expect(canPayUseCost(actor as never, defendCost)).toBe(false);
		expect(await payCost(actor as never, defendCost)).toBeNull();
	});

	it('after the 1/turn Defend option is used, the item cannot be used that turn', async () => {
		const { actor, item, defendCost } = zephyr();
		expect(validateItemChargeConsumption(item as never).ok).toBe(true);

		expect(await payCost(actor as never, defendCost)).not.toBeNull();

		expect(validateItemChargeConsumption(item as never)).toMatchObject({
			ok: false,
			failure: { code: 'usedThisTurn' },
		});
	});

	it('the item is used again on the next turn', async () => {
		const { item } = zephyr();
		await consumeOnResolvedItemUse(item as never);
		expect(validateItemChargeConsumption(item as never).ok).toBe(false);

		(globals.game as Record<string, unknown>).combat = {
			id: 'c1',
			started: true,
			round: 2,
			turn: 2,
		};

		expect(validateItemChargeConsumption(item as never).ok).toBe(true);
	});

	it('outside combat there is no limit', async () => {
		(globals.game as Record<string, unknown>).combat = null;
		const { item } = zephyr();

		await consumeOnResolvedItemUse(item as never);

		expect(validateItemChargeConsumption(item as never).ok).toBe(true);
	});
});

const SHADOW_BLAST = readItem('packs/spells/core/necrotic/shadow-blast.json');
const VENGEFUL_BLAST = readItem(
	'packs/classFeatures/core/shadowmancer/greater-invocations/vengeful-blast.json',
);

const game = () => globals.game as Record<string, unknown>;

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
		saved = { combat: game().combat };
		game().combat = { id: 'c1', started: true, round: 1, turn: 0 };
	});

	afterEach(() => {
		Object.assign(game(), saved);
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

	it('shows no pool on the sheet', () => {
		const { actor } = shadowmancer();

		expect(getPoolsForItem(actor, 'item')).toEqual([]);
	});
});

const STRIKE = readItem(
	'packs/classFeatures/core/commander/commanders-order/coordinated-strike.json',
);
const ROUND = 'coordinated-strike-round';

/** A Commander with INT 2 and Coordinated Strike, its 1/round use stored as `roundUses`. */
function commander(roundUses = 1) {
	const rules = (STRIKE.system.rules as Record<string, unknown>[]).map((rule) => ({
		...rule,
		// The test Roll has no max().
		...(rule.max === 'max(@intelligence, 0)' ? { max: '@intelligence' } : {}),
		appliesTo: () => Object.keys((rule.predicate as object) ?? {}).length < 1,
	}));
	const { recoveries } = (STRIKE.system.rules as Record<string, unknown>[]).find(
		(rule) => rule.identifier === ROUND,
	)!;
	const stored = { identifier: ROUND, current: roundUses, max: 1, seeded: true, recoveries };
	const hero = heroWithItem({
		name: STRIKE.name,
		type: 'feature',
		rules,
		rollData: { intelligence: 2 },
		itemFlags: { [SYSTEM_ID]: { chargePools: { [ROUND]: stored } } },
	});
	const storedRound = () =>
		(hero.item.flags[SYSTEM_ID].chargePools as Record<string, { current: number }>)[ROUND].current;
	const roundPool = () =>
		Object.values(buildEffectiveChargePoolMap(hero.actor as never)).find(
			(pool) => pool.identifier === ROUND,
		)!;
	return { ...hero, storedRound, roundPool };
}

async function use(item: unknown) {
	const check = validateItemChargeConsumption(item as never);
	return check.ok ? consumeOnResolvedItemUse(item as never) : check;
}

describe('a 1/round pool', () => {
	let saved: Record<string, unknown>;

	beforeEach(() => {
		saved = { combat: game().combat, combats: game().combats, settings: game().settings };
		Object.assign(game(), {
			combat: null,
			combats: { contents: [] },
			settings: { get: () => true },
		});
	});

	afterEach(() => {
		Object.assign(game(), saved);
	});

	it('out of combat, is not spent by a use and does not limit the next use', async () => {
		const { storedRound, item } = commander();

		expect((await use(item)).ok).toBe(true);
		const second = await use(item);

		expect(second.ok).toBe(true);
		expect(second.consumption).toEqual([
			expect.objectContaining({ previousValue: 1, currentValue: 0, maxValue: 2 }),
		]);
		expect(storedRound()).toBe(1);
	});

	it('out of combat, is not spent by a rule or the roll window', async () => {
		const { actor, storedRound, roundPool } = commander();

		expect(await spendRuleCharge(actor as never, ROUND)).toBe(true);
		expect(
			await spendChosenCharges(actor as never, [{ poolId: roundPool().id, count: 1 }]),
		).toEqual([]);
		expect(storedRound()).toBe(1);
	});

	it('out of combat, reads as full when it was stored as spent', () => {
		const { actor, roundPool } = commander(0);
		const tags = new Set<string>();
		populateChargePoolTags(actor as never, tags);

		expect(roundPool().current).toBe(1);
		expect(tags).toContain(`self:${ROUND}ChargePool:1`);
		expect(getChargePoolRollData(actor as never)[ROUND]).toEqual({ current: 1 });
	});

	it('is full when the hero comes into combat, also when it was stored as spent', async () => {
		const { actor, storedRound, roundPool } = commander(0);
		inCombat(actor);
		expect(roundPool().current).toBe(0);

		await refillTurnPools(actor as never);

		expect(storedRound()).toBe(1);
	});

	it('is 1/round in combat', async () => {
		const { actor, item } = commander();
		inCombat(actor);

		expect((await use(item)).ok).toBe(true);
		expect(await use(item)).toMatchObject({
			ok: false,
			failure: { code: 'insufficientCharges', poolIdentifier: ROUND },
		});
	});

	it('is 1/round in a combat that this client does not view', async () => {
		const { actor, item } = commander();
		const combat = { id: 'c2', started: true, combatants: { contents: [{ actor }] } };
		game().combats = { contents: [combat] };

		await use(item);

		expect(await use(item)).toMatchObject({ ok: false });
	});
});
