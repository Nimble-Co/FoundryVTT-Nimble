import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import type { CastCostPayer } from '#types/spellCost.d.ts';
import {
	effectById,
	expectLastsUntil,
	onEvent,
	packRuleFailures,
	readItem,
	rootSteps,
} from '../../../../tests/fixtures/packContent.js';
import { FreeSpellCostRule } from '../../../models/rules/freeSpellCost.js';
import { type MomentSubject, momentReached } from '../../lastsUntil/momentReached.js';
import { resolveSpellCost } from '../spellCost.js';

const FILE =
	'packs/classFeatures/core/shadowmancer/shadowmancer-subclasses/reaver/my-blood-my-power.json';
const POOL = 'pilfered-power';

const item = readItem(FILE);
const [woundStep, applyStep] = rootSteps(item);

/** The shipped Free Spell Cost rule, on a copy of the effect held by a creature. */
function shippedFreeRule(): FreeSpellCostRule {
	const effect = effectById(item, applyStep.effectId);
	const [data] = effect.system.rules;
	const holder = Object.setPrototypeOf({ getDomain: () => new Set<string>() }, Actor.prototype);
	const copy = {
		documentName: 'ActiveEffect',
		uuid: 'Actor.r.ActiveEffect.e',
		parent: holder,
		target: holder,
	};
	const rule = new FreeSpellCostRule(data as never, { parent: copy as never, strict: false });
	Object.assign(rule, data);
	Object.defineProperty(rule, 'predicate', {
		get: () => ({ size: 0, test: () => true }),
		configurable: true,
	});
	Object.defineProperty(rule, 'parent', { get: () => copy, configurable: true });
	return rule;
}

/** A Reaver whose class pays tiered spells with 1 Pilfered Power, with the given rules. */
function reaver(rules: unknown[]): CastCostPayer {
	const classItem = {
		id: 'class-1',
		type: 'class',
		system: {
			spellcasting: {
				castAtHighestTier: true,
				cost: { poolIdentifier: POOL, amount: '1', overdraftConsequence: 'halfMaxHpDamage' },
			},
		},
		rules: new Map([
			[
				'0',
				{
					type: 'chargePool',
					id: 'pool-rule',
					identifier: POOL,
					label: 'Pilfered Power',
					scope: 'item',
					max: '3',
					initial: 'max',
					recoveries: [],
				},
			],
		]),
		flags: { [SYSTEM_ID]: { chargePools: { [POOL]: { current: 2, max: 3 } } } },
		update: vi.fn(async () => ({})),
	};
	return {
		type: 'character',
		system: { resources: { mana: { current: 0, max: 0 } }, attributes: { hp: { max: 20 } } },
		items: { contents: [classItem], get: () => classItem },
		flags: { [SYSTEM_ID]: { chargePools: {} } },
		rules,
		getRollData: () => ({}),
		getFlag: () => undefined,
		update: vi.fn(async () => ({})),
		applyDamage: vi.fn(async () => undefined),
	} as unknown as CastCostPayer;
}

const tieredSpell = { system: { tier: 2 } };

beforeEach(() => {
	(globalThis as unknown as { game: { settings?: unknown } }).game.settings = {
		get: vi.fn(() => true),
	};
});

afterEach(() => {
	(globalThis as unknown as { game: { settings?: unknown } }).game.settings = undefined;
});

describe('My Blood, My Power pack item', () => {
	it('has only valid rules', async () => {
		expect(await packRuleFailures(item)).toEqual([]);
	});

	it('gives the user 1 Wound, then its effect', () => {
		expect(woundStep).toMatchObject({ type: 'wound', amount: 1, recipient: 'self' });
		expect(applyStep).toMatchObject({ type: 'applyEffect', recipient: 'self' });
		expect(rootSteps(item)).toHaveLength(2);
	});

	it('the effect makes a tiered spell free of Pilfered Power', () => {
		const effect = effectById(item, applyStep.effectId);
		expect(effect).toMatchObject({ name: 'My Blood, My Power', transfer: false, disabled: false });

		expect(resolveSpellCost(reaver([]), tieredSpell)).toMatchObject({ amount: 1 });
		expect(resolveSpellCost(reaver([shippedFreeRule()]), tieredSpell)).toMatchObject({
			type: 'pool',
			poolIdentifier: POOL,
			amount: 0,
		});
	});

	it('the effect ends when its holder casts a tiered spell, and at no other time', () => {
		const effect = effectById(item, applyStep.effectId);
		expectLastsUntil(effect, [onEvent('holder', 'nextSpell')]);

		const holder = {};
		const subject = { holder } as unknown as MomentSubject;
		const [moment] = effect.system.lastsUntil;
		const cast = (event: string, actor: object) =>
			momentReached(moment, subject, { type: 'event', event, actor } as never);

		expect(cast('nextSpell', holder)).toBe(true);
		expect(cast('castSpell', holder)).toBe(false);
		expect(cast('nextSpell', {})).toBe(false);
	});
});
