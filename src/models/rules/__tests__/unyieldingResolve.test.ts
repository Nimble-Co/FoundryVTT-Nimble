import { describe, expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import { alterPendingWound } from '#utils/wounds/pendingWound.js';
import {
	effectById,
	exactMoment,
	expectNineKeys,
	type Json,
	onEvent,
	packRuleFailures,
	readItem,
	rulesOfType,
} from '../../../../tests/fixtures/packContent.js';
import { Predicate } from '../../../etc/Predicate.js';
import { PendingWoundRule } from '../pendingWound.js';

const ZEPHYR = 'packs/classFeatures/core/zephyr/zephyr-progression';
const RESOLVE = readItem(`${ZEPHYR}/unyielding-resolve.json`);
const MOMENTUM = readItem(`${ZEPHYR}/kinetic-momentum.json`);
const BURST = readItem(`${ZEPHYR}/burst-of-speed.json`);

type Pools = Record<string, Record<string, unknown>>;

/** A pack item with its pool rules as plain data, each predicate tested against the actor's domain. */
function heldItem(id: string, item: Json, domain: Set<string>, pools: Pools) {
	const poolRules = (item.system.rules as Json[]).filter((rule) =>
		['chargePool', 'modifyPool'].includes(rule.type),
	);
	return {
		id,
		name: item.name,
		flags: { [SYSTEM_ID]: { chargePools: pools } },
		rules: new Map(
			poolRules.map((rule) => [
				rule.id,
				{ ...rule, appliesTo: () => new Predicate(rule.predicate ?? {}).test(domain) },
			]),
		),
		update: async (changes: Record<string, Pools>) => {
			const next = changes[`flags.${SYSTEM_ID}.chargePools`] ?? {};
			for (const [key, state] of Object.entries(next)) pools[key] = { ...pools[key], ...state };
		},
	};
}

function zephyr(level: number, wounds = 0) {
	const domain = new Set([`level:${level}`]);
	const resolvePools: Pools = {};
	const burstPools: Pools = {};
	const items = [
		heldItem('resolve', RESOLVE, domain, resolvePools),
		heldItem('momentum', MOMENTUM, domain, {}),
		heldItem('burst', BURST, domain, burstPools),
	];
	const actor = {
		uuid: 'Actor.Zephyr',
		name: 'Zephyr',
		type: 'character',
		rules: [] as unknown[],
		flags: {},
		system: { attributes: { wounds: { value: wounds, max: 6 } }, levelUpHistory: [] },
		items: { contents: items, get: (id: string) => items.find((item) => item.id === id) },
		getRollData: () => ({ dexterity: 3 }),
		getDomain: () => domain,
		update: async () => undefined,
	};
	const parent = { isEmbedded: true, actor, name: RESOLVE.name, uuid: 'item', getDomain: () => [] };
	actor.rules = rulesOfType(RESOLVE.system.rules, 'pendingWound').map((source) => {
		const rule = new PendingWoundRule(
			{ type: 'pendingWound' } as never,
			{ parent, strict: false } as never,
		);
		Object.assign(rule, { ...source });
		Object.defineProperty(rule, 'actor', { get: () => actor, configurable: true });
		Object.defineProperty(rule, 'parentDocument', { get: () => parent, configurable: true });
		Object.defineProperty(rule, 'predicate', {
			get: () => new Predicate(source.predicate ?? {}),
			configurable: true,
		});
		return rule;
	});
	const charges = () => (resolvePools['unyielding-resolve']?.current as number | undefined) ?? 1;
	const bursts = () => (burstPools['burst-of-speed']?.current as number | undefined) ?? 0;
	return { actor, charges, bursts };
}

describe('Unyielding Resolve', () => {
	it('builds every rule through its schema', async () => {
		expect(await packRuleFailures(RESOLVE)).toEqual([]);
	});

	it('holds 1 charge each encounter, 2 from level 10 and 3 from level 17', () => {
		const rules = RESOLVE.system.rules as Json[];
		expect(rulesOfType(rules, 'chargePool')).toEqual([
			expect.objectContaining({
				identifier: 'unyielding-resolve',
				max: '1',
				recoveries: [{ trigger: 'encounterEnd', mode: 'refresh', value: '1' }],
			}),
		]);
		expect(rulesOfType(rules, 'modifyPool')).toEqual([
			expect.objectContaining({
				poolIdentifier: 'unyielding-resolve',
				maxDelta: '1',
				predicate: { level: { min: 10 } },
			}),
			expect.objectContaining({
				poolIdentifier: 'unyielding-resolve',
				maxDelta: '1',
				predicate: { level: { min: 17 } },
			}),
		]);
	});

	it.each([
		[4, 1],
		[10, 2],
		[17, 3],
	])('at level %i negates the first %i Wounds with no click', async (level, negates) => {
		const { actor, charges } = zephyr(level);
		const outcome = await alterPendingWound({
			actor,
			amount: 3,
			choose: async () => {
				throw new Error('Unyielding Resolve must not ask');
			},
		});
		expect(outcome.negated).toBe(negates);
		expect(outcome.land).toBe(3 - negates);
		expect(charges()).toBe(0);
	});

	it('at level 10 negates both Wounds of one event, and spends 2 charges', async () => {
		const { actor, charges } = zephyr(10);
		const outcome = await alterPendingWound({ actor, amount: 2, cause: 'dyingDamage' });
		expect(outcome).toMatchObject({ land: 0, negated: 2 });
		expect(charges()).toBe(0);
	});

	it('at level 10 negates one Wound of each of two events, then lets the next land', async () => {
		const { actor, charges } = zephyr(10);
		expect((await alterPendingWound({ actor, amount: 1 })).land).toBe(0);
		expect(charges()).toBe(1);
		expect((await alterPendingWound({ actor, amount: 1 })).land).toBe(0);
		expect(charges()).toBe(0);
		expect((await alterPendingWound({ actor, amount: 1 })).land).toBe(1);
	});

	it('still gives Kinetic Momentum a Burst of Speed for each negated Wound', async () => {
		const { actor, bursts } = zephyr(10);
		await alterPendingWound({ actor, amount: 2, cause: 'dyingDamage' });
		expect(bursts()).toBe(2);
	});

	describe('at level 17, while Dying', () => {
		const [rule] = rulesOfType(RESOLVE.system.rules, 'applyCondition');
		const applies = (level: number) =>
			new Predicate(rule.predicate).test(new Set([`level:${level}`]));

		it('puts its effect on you when you start Dying, from level 17', () => {
			expect(rule).toMatchObject({ trigger: 'onDying', condition: '', wounds: 0 });
			expect(applies(16)).toBe(false);
			expect(applies(17)).toBe(true);
		});

		it('gives advantage on STR saves, and on no other save, until you are healed', () => {
			const effect = effectById(RESOLVE, rule.effectId);
			expect(effect.transfer).toBe(false);
			expect(effect.statuses).toEqual([]);
			expect(effect.system.changes).toEqual([
				{
					key: 'system.savingThrows.strength.defaultRollMode',
					type: 'add',
					value: '1',
					phase: 'initial',
					priority: null,
				},
			]);
			expect(effect.system.lastsUntil).toEqual([exactMoment(onEvent('holder', 'healed'))]);
			expectNineKeys(effect, ['damageTypes']);
		});
	});
});
