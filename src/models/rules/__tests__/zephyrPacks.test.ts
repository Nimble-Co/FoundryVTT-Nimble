import { describe, expect, it } from 'vitest';
import {
	type Json,
	packRuleFailures,
	readItem,
	rulesOfType,
} from '../../../../tests/fixtures/packContent.js';
import { getCombatantBaseActionMax } from '../../../documents/combat/combatantSystem.js';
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
