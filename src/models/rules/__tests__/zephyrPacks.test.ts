import { describe, expect, it } from 'vitest';
import { getCombatantBaseActionMax } from '#documents/combat/combatantSystem.js';
import { SYSTEM_ID } from '#system';
import { stackingCopyOf, stackUp } from '#utils/actor/effectStacks.js';
import {
	applyRecoveryTriggersToPools,
	buildEffectiveChargePoolMap,
} from '#utils/chargePool/helpers.js';
import type { CharacterActorLike } from '#utils/chargePool/types.js';
import {
	allSteps,
	combatEnds,
	effectById,
	exactMoment,
	expectNineKeys,
	type Json,
	packRuleFailures,
	readItem,
	rulesOfType,
	stepApplying,
} from '../../../../tests/fixtures/packContent.js';
import { inCombat } from '../../../../tests/fixtures/pools.js';
import getDeterministicBonus from '../../../dice/getDeterministicBonus.js';
import { Predicate } from '../../../etc/Predicate.js';
import { DyingActionLimitRule } from '../dyingActionLimit.js';
import { GrantMovementRule } from '../grantMovement.js';
import { MaxActionBonusRule } from '../maxActionBonus.js';

const ZEPHYR = 'packs/classFeatures/core/zephyr';

interface Creature {
	system: { attributes: Record<string, unknown> };
	getRollData: () => Record<string, unknown>;
	getDomain: () => Set<string>;
}

function creature(tags: string[] = []): Creature {
	const domain = new Set(tags);
	return {
		system: { attributes: {} },
		getRollData: () => ({ strength: 3 }),
		getDomain: () => domain,
	};
}

type RuleClass = new (data: never, options: never) => { afterPrepareData(): void };

/** The pack rule built as the actor holds it, with its real predicate. */
function holdRule(Rule: RuleClass, source: Json, actor: Creature) {
	const item = {
		isEmbedded: true,
		actor,
		name: 'Zephyr feature',
		uuid: 'Item.z',
		getDomain: () => new Set(),
	};
	const rule = new Rule(source as never, { parent: item, strict: false } as never);
	Object.assign(rule, { ...source });
	Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
	Object.defineProperty(rule, 'predicate', {
		get: () => new Predicate(source.predicate ?? {}),
		configurable: true,
	});
	return rule;
}

describe('Windborne', () => {
	const item = readItem(`${ZEPHYR}/zephyr-progression/windborne.json`);
	const rules = item.system.rules as Json[];

	function prepare(actor: Creature) {
		holdRule(
			MaxActionBonusRule as never,
			rulesOfType(rules, 'maxActionBonus')[0],
			actor,
		).afterPrepareData();
		holdRule(
			DyingActionLimitRule as never,
			rulesOfType(rules, 'dyingActionLimit')[0],
			actor,
		).afterPrepareData();
		return actor;
	}

	it('builds every rule through its schema, and keeps the Burst of Speed rule', async () => {
		expect(await packRuleFailures(item)).toEqual([]);
		expect(rulesOfType(rules, 'modifyPool')).toHaveLength(1);
	});

	it('gives 1 more action each turn', () => {
		const combatant = {
			system: { actions: { base: { current: 3, max: 3 } } },
			actor: prepare(creature()),
		};
		expect(getCombatantBaseActionMax(combatant as never)).toBe(4);
	});

	it('sets a max of 2 actions while Dying, and no limit otherwise', () => {
		expect(prepare(creature(['self:dying'])).system.attributes.dyingActionLimit).toBe(2);
		expect(prepare(creature()).system.attributes.dyingActionLimit).toBeUndefined();
	});
});

describe('Airshift', () => {
	const item = readItem(`${ZEPHYR}/martial-arts-ability/airshift.json`);
	const rules = item.system.rules as Json[];

	it('builds every rule through its schema', async () => {
		expect(await packRuleFailures(item)).toEqual([]);
	});

	it('gives climb and swim at your walk speed, and leaves terrain to the table', () => {
		const movement = { walk: 6, fly: 0, climb: 0, swim: 0, burrow: 0 };
		const actor = {
			...creature(),
			system: { attributes: { movement: { ...movement } } },
			_source: { system: { attributes: { movement } } },
			getRollData: () => ({ attributes: { movement } }),
		};
		const grants = rulesOfType(rules, 'grantMovement');
		expect(grants.map((rule) => rule.mode)).toEqual(['climb', 'swim']);
		for (const rule of grants) holdRule(GrantMovementRule as never, rule, actor).afterPrepareData();
		expect(actor.system.attributes.movement).toEqual({
			walk: 6,
			fly: 0,
			climb: 6,
			swim: 6,
			burrow: 0,
		});
	});
});

/** A Zephyr that holds the item, its 1/turn pool spent. */
function spentUser(item: Json, pool: string): CharacterActorLike {
	const held = {
		id: 'held',
		name: item.name,
		flags: { [SYSTEM_ID]: { chargePools: { [pool]: { current: 0, max: 1 } } } },
		rules: new Map((item.system.rules as Json[]).map((rule) => [rule.id, { ...rule }])),
	};
	const actor = {
		type: 'character',
		uuid: 'Actor.zephyr',
		system: { levelUpHistory: [] },
		items: { contents: [held], get: () => held },
		rules: [...held.rules.values()],
		flags: {},
		getDomain: () => new Set<string>(),
		getRollData: () => ({}),
	} as unknown as CharacterActorLike;
	inCombat(actor);
	return actor;
}

function chargesAfter(actor: CharacterActorLike, pool: string, trigger: string): number {
	const pools = applyRecoveryTriggersToPools(actor, buildEffectiveChargePoolMap(actor), [
		trigger as never,
	]);
	return Object.values(pools).find((each) => each.identifier === pool)?.current ?? -1;
}

const ROLL_DATA = { strength: 3, attributes: { wounds: { value: 2 } } };

describe.each([
	['Vital Rejuvenation', 'martial-arts-ability/vital-rejuvenation.json', 'vital-rejuvenation-use'],
	['Chain Reaction', 'zephyr-subclasses/way-of-flame/chain-reaction.json', 'chain-reaction-use'],
])('%s', (_name, file, pool) => {
	const item = readItem(`${ZEPHYR}/${file}`);
	const rules = item.system.rules as Json[];

	it('builds every rule through its schema', async () => {
		expect(await packRuleFailures(item)).toEqual([]);
	});

	it('is a use with no action that spends its 1/turn charge', () => {
		expect(item.system.activation.cost).toMatchObject({ type: 'none', isReaction: false });
		expect(rulesOfType(rules, 'chargePool')).toEqual([
			expect.objectContaining({ identifier: pool, max: '1', scope: 'item' }),
		]);
		expect(rulesOfType(rules, 'chargeConsumer')).toEqual([
			expect.objectContaining({ poolIdentifier: pool, poolScope: 'item', cost: '1' }),
		]);
	});

	it('gets its charge back at the start of each turn, and not at a turn end', () => {
		expect(chargesAfter(spentUser(item, pool), pool, 'onTurnEnd')).toBe(0);
		expect(chargesAfter(spentUser(item, pool), pool, 'onAnyTurnStart')).toBe(1);
	});
});

describe('Vital Rejuvenation', () => {
	const item = readItem(`${ZEPHYR}/martial-arts-ability/vital-rejuvenation.json`);

	it('heals 1 target HP equal to your STR', () => {
		const steps = allSteps(item);
		expect(steps).toHaveLength(1);
		expect(steps[0]).toMatchObject({ type: 'healing', healingType: 'healing', parentNode: null });
		expect(steps[0].recipient).toBeUndefined();
		expect(item.system.activation.targets.count).toBe(1);
		expect(getDeterministicBonus(steps[0].formula, ROLL_DATA as never)).toBe(3);
	});
});

describe('Chain Reaction', () => {
	const item = readItem(`${ZEPHYR}/zephyr-subclasses/way-of-flame/chain-reaction.json`);

	it('deals fire damage equal to STR+Wounds that cannot miss, to the targets you pick', () => {
		const [damage, ...outcomes] = allSteps(item);
		expect(damage).toMatchObject({
			type: 'damage',
			damageType: 'fire',
			canMiss: false,
			canCrit: false,
			parentNode: null,
		});
		expect(outcomes).toEqual([
			expect.objectContaining({
				type: 'damageOutcome',
				outcome: 'fullDamage',
				parentNode: damage.id,
			}),
		]);
		expect(getDeterministicBonus(damage.formula, ROLL_DATA as never)).toBe(5);
	});
});

describe('Kinetic Barrage', () => {
	const item = readItem(`${ZEPHYR}/martial-arts-ability/kinetic-barrage.json`);
	const [freeUse] = rulesOfType(item.system.rules, 'useItemFree');
	const step = allSteps(item)[0];
	const effect = effectById(item, step.effectId);

	it('builds every rule through its schema', async () => {
		expect(await packRuleFailures(item)).toEqual([]);
	});

	it('uses itself for free each time you miss an attack', () => {
		expect(freeUse).toMatchObject({ triggers: ['onMiss'], itemIdentifier: 'kinetic-barrage' });
		expect((item.name as string).slugify({ strict: true })).toBe(freeUse.itemIdentifier);
		expect(item.system.activation.cost).toMatchObject({ type: 'none', isReaction: false });
	});

	it('puts a stacking effect on you that lasts until combat ends', () => {
		expect(stepApplying(item, effect._id)).toMatchObject({ recipient: 'self', parentNode: null });
		expect(effect.transfer).toBe(false);
		expect(effect.system.stacks).toEqual({ on: true, count: 1, at: null, effectId: '' });
		expect(effect.system.lastsUntil).toEqual([exactMoment(combatEnds())]);
		expectNineKeys(effect, ['damageTypes']);
	});

	it('after two misses holds 2 stacks, for +2 STR to all damage you do', async () => {
		const [bonus] = rulesOfType(effect.system.rules, 'damageBonus');
		expect(bonus).toMatchObject({ damageType: '', delivery: 'any', source: 'any' });

		const copy: Json = { ...structuredClone(effect), id: 'copy', statuses: new Set<string>() };
		copy.update = async (changes: Record<string, unknown>) => {
			copy.system.stacks.count = changes['system.stacks.count'];
		};
		const second = stackingCopyOf({ effects: [copy] }, effect);
		expect(second).toBe(copy);
		await stackUp(second as never, { lastsUntil: effect.system.lastsUntil });

		expect(copy.system.stacks.count).toBe(2);
		expect(getDeterministicBonus(bonus.value, { strength: 3, stacks: 2 } as never)).toBe(6);
	});
});
