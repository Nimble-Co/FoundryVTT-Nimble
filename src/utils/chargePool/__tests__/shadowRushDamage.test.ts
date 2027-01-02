import { describe, expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import {
	type Json,
	packRuleFailures,
	readItem,
	rulesOfType,
	stepById,
} from '../../../../tests/fixtures/packContent.js';
import { buildEffectiveChargePoolMap, getChargePoolRollData } from '../helpers.js';

const INVOCATIONS = 'packs/classFeatures/core/shadowmancer/greater-invocations';
const shadowRush = readItem(`${INVOCATIONS}/shadow-rush.json`);
const shadowMagus = readItem(`${INVOCATIONS}/shadow-magus.json`);

function ownedItem(data: Json, id: string) {
	return {
		id,
		name: data.name,
		type: 'feature',
		flags: {} as Json,
		rules: new Map(
			(data.system.rules as Json[]).map((rule) => [rule.id, { ...rule, appliesTo: () => true }]),
		),
	};
}

/** A Shadowmancer who holds the shipped features. */
function shadowmancer(...features: Json[]) {
	const items = features.map((data, index) => ownedItem(data, `item${index}`));
	return {
		type: 'character',
		system: {},
		flags: {},
		rules: items.flatMap((item) => [...item.rules.values()]),
		items: { contents: items, get: (id: string) => items.find((item) => item.id === id) },
		getRollData: () => ({}),
	};
}

/** The damage of the Shadow Rush card, with its pool reference filled in from the roll data. */
function damageOf(actor: ReturnType<typeof shadowmancer>) {
	const formula = stepById(shadowRush, 'srMaxDamageNode1')?.formula as string;
	const pools = getChargePoolRollData(actor as never);
	return Number(
		formula.replace(/@pools\.([a-z-]+)\.faces/, (_, pool: string) => String(pools[pool]?.faces)),
	);
}

describe('Shadow Rush damage', () => {
	it('is 12 without Shadow Magus, the max of a d12 minion', () => {
		expect(damageOf(shadowmancer(shadowRush))).toBe(12);
	});

	it('is 10 with Shadow Magus, the max of a d10 minion', () => {
		expect(damageOf(shadowmancer(shadowRush, shadowMagus))).toBe(10);
		expect(damageOf(shadowmancer(shadowMagus, shadowRush))).toBe(10);
	});

	it('is 10 when Shadow Magus is taken after the pool was stored with a d12', () => {
		const actor = shadowmancer(shadowRush, shadowMagus);
		const [rush] = actor.items.contents;
		const [poolRule] = rulesOfType(shadowRush.system.rules, 'chargePool');
		const identifier = poolRule?.identifier as string;
		rush!.flags = {
			[SYSTEM_ID]: { chargePools: { [identifier]: { current: 1, max: 1, dieSize: 'd12' } } },
		};

		// What the pool sync writes.
		const synced = Object.values(buildEffectiveChargePoolMap(actor as never))[0];
		expect(synced?.dieSize).toBe('d10');
		rush!.flags[SYSTEM_ID].chargePools[identifier].dieSize = synced?.dieSize;

		expect(damageOf(actor)).toBe(10);
	});

	it('has only valid rules, and a pool the sheet does not show', async () => {
		expect(await packRuleFailures(shadowRush)).toEqual([]);
		expect(await packRuleFailures(shadowMagus)).toEqual([]);
		expect(shadowRush.system.rules).toEqual([
			expect.objectContaining({ type: 'chargePool', hidden: true, showAsResource: false }),
			expect.objectContaining({
				type: 'modifySummonCommand',
				summonIdentifier: 'shadow-minion',
				sacrifice: true,
			}),
		]);
	});
});
