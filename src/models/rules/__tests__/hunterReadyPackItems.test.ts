import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	combatEnds,
	endOfHoldersNextTurn,
	exactMoment,
	type Json,
	onEvent,
	packRuleFailures,
	readItem,
	rulesOfType,
} from '../../../../tests/fixtures/packContent.js';
import resolveCharacterItemActionCost from '../../../documents/actor/resolveCharacterItemActionCost.js';
import { Predicate } from '../../../etc/Predicate.js';
import { validateItemChargeConsumption } from '../../../utils/chargePool/chargePoolConsume.js';
import { adjustPool } from '../../../utils/chargePool/chargePoolRecover.js';
import { ChargePoolRuleConfig } from '../../../utils/chargePool/chargePoolRuleConfig.js';
import {
	applyRecoveryTriggersToPools,
	buildEffectiveChargePoolMap,
} from '../../../utils/chargePool/helpers.js';
import type { CharacterActorLike } from '../../../utils/chargePool/types.js';
import { heldAdvantageForAttack } from '../../../utils/heldChange/heldChange.js';
import { anyMomentReached, type MomentSubject } from '../../../utils/lastsUntil/momentReached.js';
import { ActionCostRule } from '../actionCost.js';
import { ApplyConditionRule } from '../applyCondition.js';
import { ArmorClassRule } from '../armorClass.js';

const HUNTER = 'packs/classFeatures/core/hunter';
const SHADOWPATH = `${HUNTER}/hunter-subclasses/keeper-of-the-shadowpath`;
const WILDHEART = `${HUNTER}/hunter-subclasses/keeper-of-the-wildheart`;
const FILES = {
	ambusher: `${SHADOWPATH}/ambusher.json`,
	huntersMark: `${HUNTER}/hunter-progression/hunters-mark.json`,
	herbalist: `${WILDHEART}/resourceful-herbalist.json`,
	healingSalve: `${WILDHEART}/healing-salve.json`,
	survivalist: `${WILDHEART}/unparalleled-survivalist.json`,
};

const WILL = 3;
const SALVES = 'actor:healing-salves';

function liveRule<T>(RuleClass: new (...args: never[]) => T, data: Json, parent: Json): T {
	const rule = new RuleClass({ type: data.type } as never, { parent, strict: false } as never);
	Object.assign(rule as object, { ...data, predicate: new Predicate(data.predicate ?? {}) });
	Object.defineProperty(rule, 'parent', { get: () => parent, configurable: true });
	return rule;
}

function packRules(item: Json): Json[] {
	return (item.system.rules as Json[]).map((rule) => ({ ...rule, appliesTo: () => true }));
}

describe('every Hunter ready item', () => {
	it('has rules that Foundry accepts', async () => {
		for (const file of Object.values(FILES)) {
			expect(await packRuleFailures(readItem(file)), file).toEqual([]);
		}
	});
});

describe('Ambusher', () => {
	const ambusher = readItem(FILES.ambusher);
	const huntersMark = readItem(FILES.huntersMark);
	const globals = globalThis as unknown as { CONFIG: Json };
	const savedClass = globals.CONFIG.ActiveEffect?.documentClass;

	afterEach(() => {
		globals.CONFIG.ActiveEffect.documentClass = savedClass;
		vi.unstubAllGlobals();
	});

	/** The effects that Ambusher puts on its Hunter when `who` rolls Initiative. */
	async function rollInitiative(who: 'hunter' | 'other'): Promise<{ hunter: Json; made: Json[] }> {
		const made: Json[] = [];
		vi.stubGlobal('fromUuid', async () => null);
		vi.stubGlobal('fromUuidSync', () => null);
		globals.CONFIG.ActiveEffect.documentClass = {
			create: vi.fn(async (data: Json) => {
				const effect = { ...data, id: `effect${made.length}`, uuid: `Effect.${made.length}` };
				made.push(effect);
				return effect;
			}),
			deleteDocuments: vi.fn(async () => []),
		};
		const hunter: Json = {
			uuid: 'Actor.hunter',
			name: 'Hunter',
			type: 'character',
			isOwner: true,
			effects: [],
			getDomain: () => new Set<string>(),
			getRollData: () => ({ will: WILL }),
		};
		const item: Json = {
			isEmbedded: true,
			actor: hunter,
			name: ambusher.name,
			uuid: 'Actor.hunter.Item.ambusher',
			getDomain: () => new Set<string>(),
			effects: new Map(
				(ambusher.effects as Json[]).map((effect) => [
					effect._id,
					{ ...effect, transfer: effect.transfer, toObject: () => structuredClone(effect) },
				]),
			),
		};
		const rules = rulesOfType(ambusher.system.rules, 'applyCondition');
		const actor = who === 'hunter' ? hunter : { uuid: 'Actor.other' };
		for (const data of rules) {
			await liveRule(ApplyConditionRule, data, item).onInitiativeRolled({ actor } as never);
		}
		return { hunter, made };
	}

	it('puts nothing on the Hunter when another creature rolls Initiative', async () => {
		const { made } = await rollInitiative('other');
		expect(made).toEqual([]);
	});

	it('gives advantage to the first attack of the encounter only, until combat ends', async () => {
		const { hunter, made } = await rollInitiative('hunter');
		const advantage = made.filter((effect) =>
			(effect.system.rules as Json[]).some((rule) => rule.type === 'heldRoll'),
		);
		expect(advantage).toHaveLength(1);
		expect(advantage[0].system.lastsUntil).toEqual([exactMoment(combatEnds())]);

		hunter.effects = advantage;
		const changes = heldAdvantageForAttack({
			attacker: hunter as never,
			target: null,
			area: false,
			delivery: 'ranged' as never,
		});
		expect(changes).toEqual([
			expect.objectContaining({ kind: 'advantage', value: 1, spentBy: 'oneRoll' }),
		]);
	});

	it("makes Hunter's Mark cost no action until you apply it or the end of your next turn", async () => {
		const { hunter, made } = await rollInitiative('hunter');
		const free = made.filter((effect) =>
			(effect.system.rules as Json[]).some((rule) => rule.type === 'actionCost'),
		);
		expect(free).toHaveLength(1);
		expect(free[0].system.lastsUntil).toEqual([
			exactMoment(onEvent('holder', 'applyEffect', { effectName: 'marked' })),
			exactMoment(endOfHoldersNextTurn),
		]);

		const mark = {
			type: huntersMark.type,
			system: { ...huntersMark.system, identifier: huntersMark.name.slugify({ strict: true }) },
		};
		expect(resolveCharacterItemActionCost(hunter, mark)).toBe(1);

		const effectParent = { ...free[0], documentName: 'ActiveEffect', target: hunter };
		hunter.rules = (free[0].system.rules as Json[]).map((data) =>
			liveRule(ActionCostRule, data, effectParent),
		);
		Object.defineProperty(hunter.rules[0], 'actor', { get: () => hunter });
		expect(resolveCharacterItemActionCost(hunter, mark)).toBe(0);
		expect(
			resolveCharacterItemActionCost(hunter, {
				...mark,
				system: { ...mark.system, identifier: 'other' },
			}),
		).toBe(1);
	});

	it("ends the free Hunter's Mark when you mark a quarry, and not when another creature does", async () => {
		const { hunter, made } = await rollInitiative('hunter');
		const free = made.find((effect) =>
			(effect.system.rules as Json[]).some((rule) => rule.type === 'actionCost'),
		) as Json;
		const subject = { holder: hunter, source: hunter, held: null } as unknown as MomentSubject;
		const applied = (actor: object) => ({
			type: 'event' as const,
			event: 'applyEffect' as const,
			actor,
			effectName: 'Marked (Hunter)',
			statuses: ['marked'],
		});
		expect(anyMomentReached(free.system.lastsUntil, subject, applied(hunter))).toBe(true);
		expect(anyMomentReached(free.system.lastsUntil, subject, applied({}))).toBe(false);
	});
});

describe('Resourceful Herbalist and Healing Salve', () => {
	const herbalist = readItem(FILES.herbalist);
	const salve = readItem(FILES.healingSalve);

	function wildheartHero(current?: number) {
		const items: Json[] = [
			{
				id: herbalist._id,
				name: herbalist.name,
				rules: new Map(packRules(herbalist).map((r) => [r.id, r])),
				flags: {},
				update: vi.fn(),
			},
			{
				id: salve._id,
				name: salve.name,
				uuid: `Item.${salve._id}`,
				rules: new Map(packRules(salve).map((r) => [r.id, r])),
				flags: {},
				update: vi.fn(),
			},
		];
		const actor: Json = {
			type: 'character',
			uuid: 'Actor.hunter',
			system: { levelUpHistory: [] },
			items: { contents: items, get: (id: string) => items.find((item) => item.id === id) },
			flags:
				current === undefined
					? {}
					: {
							[ChargePoolRuleConfig.flagScope]: {
								[ChargePoolRuleConfig.flagKey]: {
									[SALVES]: { identifier: 'healing-salves', current, max: WILL, seeded: true },
								},
							},
						},
			getRollData: () => ({ will: WILL }),
			update: vi.fn(async (changes: Json) => {
				const next = changes[ChargePoolRuleConfig.flagPath] as Json | undefined;
				if (!next) return;
				const map = (actor.flags[ChargePoolRuleConfig.flagScope] ??= {});
				map[ChargePoolRuleConfig.flagKey] = {
					...(map[ChargePoolRuleConfig.flagKey] ?? {}),
					...next,
				};
			}),
		};
		for (const item of items) item.actor = actor;
		return { actor: actor as unknown as CharacterActorLike, salveItem: items[1] };
	}

	const salvesOf = (actor: CharacterActorLike) => buildEffectiveChargePoolMap(actor)[SALVES];

	it('holds a salve pool with a max of your WIL, that starts empty', () => {
		const { actor } = wildheartHero();
		expect(salvesOf(actor)).toMatchObject({ max: WILL, current: 0 });
	});

	it('empties the salve pool on a Safe Rest, and not on a Field Rest', () => {
		const { actor } = wildheartHero(2);
		const pools = buildEffectiveChargePoolMap(actor);
		expect(applyRecoveryTriggersToPools(actor, pools, ['safeRest'])[SALVES].current).toBe(0);
		expect(applyRecoveryTriggersToPools(actor, pools, ['fieldRest'])[SALVES].current).toBe(2);
	});

	it('crafts salves up to your WIL with one use, and the use has no limit', async () => {
		const [step, ...more] = herbalist.system.activation.effects as Json[];
		expect(more).toEqual([]);
		expect(step).toMatchObject({
			type: 'pool',
			poolType: 'charge',
			action: 'fillCount',
			poolIdentifier: SALVES,
		});
		expect(herbalist.system.activation.cost).toMatchObject({ type: 'none' });
		expect(rulesOfType(herbalist.system.rules, 'chargeConsumer')).toEqual([]);

		const { actor } = wildheartHero(1);
		await adjustPool(actor as never, step.poolIdentifier, 'add', step.value);
		expect(salvesOf(actor).current).toBe(WILL);
	});

	it('spends 1 salve for each Healing Salve use, and refuses a use with no salves', () => {
		expect(rulesOfType(salve.system.rules, 'chargeConsumer')).toEqual([
			expect.objectContaining({ poolIdentifier: 'healing-salves', poolScope: 'actor', cost: '1' }),
		]);
		expect(salve.system.activation.effects).toEqual([
			expect.objectContaining({ type: 'healing', formula: '(@will)d6' }),
		]);

		expect(validateItemChargeConsumption(wildheartHero(WILL).salveItem as never).ok).toBe(true);
		expect(validateItemChargeConsumption(wildheartHero(0).salveItem as never).ok).toBe(false);
	});
});

describe('Unparalleled Survivalist', () => {
	const survivalist = readItem(FILES.survivalist);

	it('adds your WIL to your armor', () => {
		const [data, ...more] = rulesOfType(survivalist.system.rules, 'armorClass');
		expect(more).toEqual([]);
		const hero: Json = {
			type: 'character',
			getDomain: () => new Set<string>(),
			getRollData: () => ({ will: WILL }),
			system: { attributes: { armor: { components: [] } } },
		};
		const parent = {
			isEmbedded: true,
			actor: hero,
			name: survivalist.name,
			getDomain: () => new Set(),
		};
		liveRule(ArmorClassRule, data, parent).afterPrepareData();
		expect(hero.system.attributes.armor.components).toEqual([
			expect.objectContaining({ mode: 'add', value: WILL }),
		]);
	});

	it('keeps its free move before a ranged weapon attack', () => {
		expect(rulesOfType(survivalist.system.rules, 'freeMove')).toEqual([
			expect.objectContaining({
				id: 'unparalleled-survivalist-move',
				trigger: 'onRangedWeaponAttack',
			}),
		]);
	});
});
