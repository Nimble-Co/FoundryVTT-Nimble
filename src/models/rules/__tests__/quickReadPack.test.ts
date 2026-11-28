import { existsSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	consumeOnResolvedItemUse,
	validateItemChargeConsumption,
} from '#utils/chargePool/chargePoolConsume.js';
import { applyEncounterRecovery, applyRestRecovery } from '#utils/chargePool/chargePoolRecover.js';
import { getPools, syncActorPools } from '#utils/chargePool/chargePoolSync.js';
import { type Json, readItem, rulesOfType } from '../../../../tests/fixtures/packContent.js';
import { Predicate } from '../../../etc/Predicate.js';
import { getSituationalRollModeOptions } from '../../../view/dialogs/CheckRollDialog.utils.js';
import { SituationalRollModeRule } from '../situationalRollMode.js';

const DIR = 'packs/classFeatures/core/the-cheat/the-cheat-progression';
const ASSESS = `${DIR}/quick-read.json`;
const EXAMINATION = `${DIR}/quick-read-examination.json`;

const files = [ASSESS, EXAMINATION].filter((file) => existsSync(file));

/** A Cheat that owns both items, with the rules the pack ships and its own pool flags. */
function cheat() {
	const actor: Json = {
		type: 'character',
		system: { levelUpHistory: [] },
		flags: { nimble: { chargePools: {} } },
		getDomain: () => new Set<string>(),
		getRollData: () => ({}),
		getFlag: () => actor.flags.nimble.chargePools,
		update: vi.fn(async () => actor),
	};
	const items = files.map((file) => {
		const data = readItem(file);
		const item: Json = {
			id: data._id,
			name: data.name,
			actor,
			flags: { nimble: { chargePools: {} } },
			rules: new Map((data.system.rules as Json[]).map((rule) => [rule.id, rule])),
		};
		item.update = vi.fn(async (changes: Json) => {
			Object.assign(item.flags.nimble.chargePools, changes['flags.nimble.chargePools'] ?? {});
			return item;
		});
		return item;
	});
	actor.items = { contents: items, get: (id: string) => items.find((item) => item.id === id) };
	return { actor, assess: items[0] as Json, examination: items[1] as Json };
}

const usesOf = (actor: Json, item: Json): number | undefined =>
	getPools(actor as never).find((pool) => pool.sourceItemId === item?.id)?.current;

const use = (item: Json) =>
	consumeOnResolvedItemUse(item as never, { isMiss: false, isCritical: false });

/** The labels the roll window of a skill check lists, from the rules in the pack. */
function offeredOn(skillKey: string): string[] {
	const actor: Json = { getDomain: () => new Set<string>() };
	actor.rules = files.flatMap((file) => {
		const data = readItem(file);
		return rulesOfType(data.system.rules, 'situationalRollMode').map((source) => {
			const parent = { isEmbedded: true, actor, name: data.name, uuid: data._id };
			const rule = new SituationalRollModeRule(source as never, {
				parent: { ...parent, getDomain: () => new Set() } as never,
				strict: false,
			});
			Object.assign(rule, source, { predicate: new Predicate((source.predicate ?? {}) as never) });
			Object.defineProperty(rule, 'parent', {
				get: () => ({ ...parent, getDomain: () => new Set() }),
				configurable: true,
			});
			return rule;
		});
	});
	return getSituationalRollModeOptions(actor as never, { type: 'skillCheck', skillKey })
		.filter((option) => option.value === 1)
		.map((option) => option.label);
}

describe('Quick Read charges', () => {
	let hero: ReturnType<typeof cheat>;

	beforeEach(async () => {
		hero = cheat();
		await syncActorPools(hero.actor as never);
	});

	it('gives each item one use', () => {
		expect(usesOf(hero.actor, hero.assess)).toBe(1);
		expect(usesOf(hero.actor, hero.examination)).toBe(1);
	});

	it('spends only the Assess use when Quick Read is used', async () => {
		expect((await use(hero.assess)).ok).toBe(true);
		expect(usesOf(hero.actor, hero.assess)).toBe(0);
		expect(usesOf(hero.actor, hero.examination)).toBe(1);
	});

	it('spends only the Examination use when Quick Read (Examination) is used', async () => {
		expect((await use(hero.examination)).ok).toBe(true);
		expect(usesOf(hero.actor, hero.examination)).toBe(0);
		expect(usesOf(hero.actor, hero.assess)).toBe(1);
	});

	it('has no second use of a spent item', async () => {
		await use(hero.assess);
		expect(validateItemChargeConsumption(hero.assess as never).ok).toBe(false);
		expect(validateItemChargeConsumption(hero.examination as never).ok).toBe(true);
	});

	it('refreshes only the Assess use when an encounter starts', async () => {
		await use(hero.assess);
		await use(hero.examination);
		await applyEncounterRecovery(hero.actor as never, 'encounterStart');
		expect(usesOf(hero.actor, hero.assess)).toBe(1);
		expect(usesOf(hero.actor, hero.examination)).toBe(0);
	});

	it('refreshes only the Examination use on a Safe Rest', async () => {
		await use(hero.assess);
		await use(hero.examination);
		await applyRestRecovery(hero.actor as never, 'safe');
		expect(usesOf(hero.actor, hero.assess)).toBe(0);
		expect(usesOf(hero.actor, hero.examination)).toBe(1);
	});
});

describe('Quick Read advantage', () => {
	const onAssess = 'Using Quick Read to Assess (1/encounter)';
	const onExamination = 'Using Quick Read (1/Safe Rest)';

	it('offers both uses on an Examination check, which can also be an Assess check', () => {
		expect(offeredOn('examination')).toEqual([onAssess, onExamination]);
	});

	it.each(['might', 'arcana', 'insight'])('offers only the Assess use on %s', (skill) => {
		expect(offeredOn(skill)).toEqual([onAssess]);
	});
});

describe('Quick Read grant', () => {
	it('grants Quick Read (Examination) once', () => {
		const granted = readItem(EXAMINATION);
		expect(granted.name).toBe('Quick Read (Examination)');
		expect(rulesOfType(readItem(ASSESS).system.rules, 'grantItem')).toEqual([
			expect.objectContaining({
				uuid: `Compendium.nimble.nimble-class-features.Item.${granted._id}`,
				allowDuplicate: false,
			}),
		]);
	});

	it('keeps the granted item out of the class progression', () => {
		const { system } = readItem(EXAMINATION);
		expect(system.gainedAtLevel).toBeNull();
		expect(system.gainedAtLevels).toEqual([]);
	});
});
