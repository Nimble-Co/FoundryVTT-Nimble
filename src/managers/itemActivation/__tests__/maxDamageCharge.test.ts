import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActiveMaxDamage } from '#types/maxDamage.d.ts';
import * as ruleChargeGate from '../../../utils/chargePool/ruleChargeGate.js';
import { giveBack } from '../../../utils/cost/costLedger.js';
import { spendMaxDamageCharge } from '../maxDamageActivation.js';

type Globals = Record<string, any>;
const globals = globalThis as Globals;

const pool = { current: 3, max: 3 };
const maxDamage = {
	rule: { chargePoolIdentifier: 'fury', chargeCost: 2 },
	tempHp: false,
} as unknown as ActiveMaxDamage;

let savedSettings: unknown;

beforeEach(() => {
	pool.current = 3;
	savedSettings = globals.game.settings;
	globals.game.settings = {
		get: (_scope: string, key: string) => key === 'automation.resourceSpending',
	};
	vi.spyOn(ruleChargeGate, 'spendRuleCharge').mockImplementation(
		async (_actor, _id, amount = 1) => {
			if (pool.current < amount) return false;
			pool.current -= amount;
			return true;
		},
	);
	vi.spyOn(ruleChargeGate, 'refundRuleCharge').mockImplementation(async (_actor, _id, amount) => {
		pool.current = Math.min(pool.max, pool.current + amount);
		return true;
	});
});

afterEach(() => {
	globals.game.settings = savedSettings;
	vi.restoreAllMocks();
});

describe('the charge of a max damage rule', () => {
	it('gives the receipt that gives back the charges it took', async () => {
		const receipt = await spendMaxDamageCharge(null, maxDamage);
		expect(pool.current).toBe(1);

		await giveBack(null, receipt!);

		expect(pool.current).toBe(3);
	});

	it('gives no receipt when the pool is short', async () => {
		pool.current = 1;

		expect(await spendMaxDamageCharge(null, maxDamage)).toBeNull();
		expect(pool.current).toBe(1);
	});

	it('gives no receipt with Resource Spending off', async () => {
		globals.game.settings = { get: () => false };

		expect(await spendMaxDamageCharge(null, maxDamage)).toBeNull();
		expect(pool.current).toBe(3);
	});
});
