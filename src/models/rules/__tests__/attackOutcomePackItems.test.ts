import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Predicate } from '../../../etc/Predicate.js';
import { AttackOutcomeRule } from '../attackOutcome.js';
import { MakeCritRule } from '../makeCrit.js';

const FEATURES = 'packs/classFeatures/core';

type RuleData = Record<string, unknown> & { type: string; predicate?: object };

function packRules(file: string): RuleData[] {
	const item = JSON.parse(readFileSync(resolve(file), 'utf8'));
	return item.system.rules as RuleData[];
}

function ruleOfType(file: string, type: string): RuleData {
	const rule = packRules(file).find((candidate) => candidate.type === type);
	if (!rule) throw new Error(`${file} has no ${type} rule`);
	return rule;
}

const ITEM_UUID = 'Actor.hero.Item.pack';

/** A rule built from pack data, on an item of a hero with these tags. */
function liveRule<T extends AttackOutcomeRule | MakeCritRule>(
	RuleClass: new (...args: never[]) => T,
	data: RuleData,
	tags: string[] = [],
): T {
	const actor = {
		uuid: 'Actor.hero',
		getDomain: () => new Set(tags),
		getFlag: () => undefined,
		getRollData: () => ({}),
		items: [],
	};
	const item = {
		isEmbedded: true,
		actor,
		name: 'Pack item',
		uuid: ITEM_UUID,
		getDomain: () => new Set<string>(),
	};
	const rule = new RuleClass(
		{ type: data.type } as never,
		{
			parent: item,
			strict: false,
		} as never,
	);
	Object.assign(rule, {
		attackSource: 'any',
		exceptItemIdentifier: '',
		...data,
		otherCreature: new Predicate((data.otherCreature ?? {}) as never),
		predicate: new Predicate((data.predicate ?? {}) as never),
		// The charge gate has its own tests. These test what the items ask for.
		chargePoolIdentifier: '',
	});
	Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
	return rule;
}

const creature = (...tags: string[]) => ({
	uuid: 'Actor.other',
	getTargetDomain: () => new Set(tags),
});

function changeOf(data: RuleData, context: Record<string, unknown>, tags: string[] = []) {
	return liveRule(AttackOutcomeRule, data, tags).changeFor({
		side: 'yourAttacks',
		delivery: 'melee',
		other: creature(),
		itemUuid: ITEM_UUID,
		damageTypes: [],
		...context,
	} as never);
}

describe('the pack items of Attack Outcome and Make It a Crit', () => {
	describe('Heads I Win, Tails You Lose', () => {
		const file = `${FEATURES}/the-cheat/the-cheat-subclasses/tools-of-the-scoundrel/heads-i-win-tails-you-lose.json`;
		const rule = ruleOfType(file, 'attackOutcome');

		it('gives "cannot miss" and crit on 1 less only while its effect tags the user', () => {
			expect(changeOf(rule, {})).toBeNull();
			expect(changeOf(rule, {}, ['self:heads-i-win'])).toMatchObject({
				cannotMiss: true,
				critRange: 1,
			});
		});

		it('applies an effect that tags the user, and spends one use', () => {
			const item = JSON.parse(readFileSync(resolve(file), 'utf8'));
			const step = item.system.activation.effects.at(-1);
			expect(step).toMatchObject({ type: 'applyEffect', recipient: 'self' });
			const effect = item.effects.find((each: { _id: string }) => each._id === step.effectId);
			expect(effect.system.rules).toEqual([
				expect.objectContaining({ type: 'tags', tags: ['self:heads-i-win'] }),
			]);
			expect(packRules(file).map((each) => each.type)).not.toContain('toggleEffect');
			expect(ruleOfType(file, 'chargeConsumer')).toMatchObject({ poolIdentifier: 'heads-i-win' });
			expect(ruleOfType(file, 'chargePool').recoveries).toEqual(
				expect.arrayContaining([expect.objectContaining({ trigger: 'encounterStart' })]),
			);
		});

		it('gives LVL temp HP to the one who uses it', () => {
			const item = JSON.parse(readFileSync(resolve(file), 'utf8'));
			expect(item.system.activation.effects).toEqual([
				expect.objectContaining({
					healingType: 'tempHealing',
					formula: '@level',
					recipient: 'self',
				}),
				expect.objectContaining({ type: 'applyEffect', recipient: 'self' }),
			]);
		});
	});

	describe("Deathbringer's Touch", () => {
		beforeEach(() => vi.stubGlobal('fromUuidSync', () => ({ type: 'object' })));
		afterEach(() => vi.unstubAllGlobals());

		const rule = ruleOfType(
			`${FEATURES}/shepherd/shepherd-subclasses/luminary-of-malice/deathbringers-touch.json`,
			'attackOutcome',
		);

		it('is an "always" crit on a melee attack against a Bloodied creature', () => {
			const other = creature('target:bloodied');
			expect(changeOf(rule, { other })?.forcedCrit).toBe('always');
			expect(changeOf(rule, { other, delivery: 'ranged' })).toBeNull();
			expect(changeOf(rule, { other: creature() })).toBeNull();
		});

		it('adds STR to the damage of the Lifebinding Spirit, and to no other item', () => {
			const bonus = ruleOfType(
				`${FEATURES}/shepherd/shepherd-subclasses/luminary-of-malice/deathbringers-touch.json`,
				'damageBonus',
			);
			expect(bonus).toMatchObject({ value: '@strength', itemIdentifier: 'lifebinding-spirit' });
			const spirit = JSON.parse(
				readFileSync(
					resolve(`${FEATURES}/shepherd/shepherd-progression/lifebinding-spirit.json`),
					'utf8',
				),
			);
			expect(spirit.system.identifier).toBe('lifebinding-spirit');
			expect(spirit.system.activation.effects).toEqual([
				expect.objectContaining({
					type: 'damage',
					formula: '1d6+@will',
					damageType: 'radiant',
					ignoreArmor: true,
				}),
				expect.objectContaining({ type: 'healing', formula: '1d6+@will' }),
			]);
		});

		it('spends its pool by itself', () => {
			expect(rule.chargePoolIdentifier).toBe('deathbringers-touch');
		});

		it("gives no crit to the Lifebinding Spirit's attack", () => {
			vi.stubGlobal('fromUuidSync', () => ({ type: 'feature', identifier: 'lifebinding-spirit' }));
			expect(changeOf(rule, { other: creature('target:bloodied') })).toBeNull();
		});
	});

	describe('Slashing', () => {
		const rule = ruleOfType(`${FEATURES}/commander/weapon-mastery/slashing.json`, 'attackOutcome');
		const unarmored = creature('target:armor:none');

		afterEach(() => vi.unstubAllGlobals());

		it('does nothing with a spell that deals slashing damage', () => {
			vi.stubGlobal('fromUuidSync', () => ({ type: 'spell' }));
			expect(changeOf(rule, { other: unarmored, damageTypes: ['slashing'] })).toBeNull();
		});

		it('cannot miss an unarmored enemy with slashing damage', () => {
			vi.stubGlobal('fromUuidSync', () => ({ type: 'object' }));
			expect(changeOf(rule, { other: unarmored, damageTypes: ['slashing'] })?.cannotMiss).toBe(
				true,
			);
		});

		it('does nothing with another damage type, or against armor', () => {
			vi.stubGlobal('fromUuidSync', () => ({ type: 'object' }));
			expect(changeOf(rule, { other: unarmored, damageTypes: ['piercing'] })).toBeNull();
			expect(
				changeOf(rule, { other: creature('target:armor:heavy'), damageTypes: ['slashing'] }),
			).toBeNull();
		});
	});

	describe('Piercing', () => {
		const rule = ruleOfType(`${FEATURES}/commander/weapon-mastery/piercing.json`, 'attackOutcome');
		const medium = creature('target:armor:medium');

		afterEach(() => vi.unstubAllGlobals());

		it('ignores Medium Armor with a piercing weapon', () => {
			vi.stubGlobal('fromUuidSync', () => ({ type: 'object' }));
			const change = changeOf(rule, { other: medium, damageTypes: ['piercing'] });
			expect(change?.ignoreArmor).toBe(true);
			expect(change?.cannotMiss).toBe(false);
		});

		it('does nothing against Heavy Armor, or with another damage type', () => {
			vi.stubGlobal('fromUuidSync', () => ({ type: 'object' }));
			expect(
				changeOf(rule, { other: creature('target:armor:heavy'), damageTypes: ['piercing'] }),
			).toBeNull();
			expect(changeOf(rule, { other: medium, damageTypes: ['slashing'] })).toBeNull();
		});

		it('does nothing with a spell that deals piercing damage', () => {
			vi.stubGlobal('fromUuidSync', () => ({ type: 'spell' }));
			expect(changeOf(rule, { other: medium, damageTypes: ['piercing'] })).toBeNull();
		});
	});

	describe('Gnatbane Weapon', () => {
		const rule = ruleOfType(
			'packs/magicItems/core/coreRules/gnatbane-weapon.json',
			'attackOutcome',
		);

		it('cannot miss a Small or Tiny creature, on its own attacks only', () => {
			for (const size of ['small', 'tiny']) {
				const other = creature(`target:size:${size}`);
				expect(changeOf(rule, { other })?.cannotMiss).toBe(true);
			}
			expect(changeOf(rule, { other: creature('target:size:medium') })).toBeNull();
			expect(
				changeOf(rule, { other: creature('target:size:tiny'), itemUuid: 'Actor.hero.Item.other' }),
			).toBeNull();
		});
	});

	describe('Shatter', () => {
		const rule = ruleOfType('packs/spells/core/ice/shatter.json', 'attackOutcome');

		it('crits on any die at its max against a Hampered target, on this spell only', () => {
			const other = creature('target:hampered');
			expect(changeOf(rule, { other, delivery: null })?.anyDieCrits).toBe(true);
			expect(changeOf(rule, { other: creature(), delivery: null })).toBeNull();
			expect(changeOf(rule, { other, itemUuid: 'Actor.hero.Item.other' })).toBeNull();
		});
	});

	describe('Unleash the Beast', () => {
		const file = `${FEATURES}/stormshifter/stormshifter-subclasses/circle-of-fang-and-claw/unleash-the-beast.json`;

		it('makes a miss of the one who rolled a crit, from a pool that refills each encounter', () => {
			const data = ruleOfType(file, 'makeCrit');
			expect(data).toMatchObject({ usedBy: 'roller', outcome: 'miss' });
			expect(data.chargePoolIdentifier).toBe('unleash-the-beast');
			const roll = { kind: 'attack', delivery: 'melee' } as const;
			const rule = liveRule(MakeCritRule, data);
			expect(rule.offersUseOn({ side: 'roller', roll })).toBe(true);
			expect(rule.offersUseOn({ side: 'target', roll })).toBe(false);
		});
	});

	describe('Bring the Pain', () => {
		const file = `${FEATURES}/zephyr/zephyr-subclasses/way-of-pain/bring-the-pain.json`;

		it('lets the target make a melee attack a crit', () => {
			const rule = liveRule(MakeCritRule, ruleOfType(file, 'makeCrit'));
			const offers = (delivery: 'melee' | 'ranged') =>
				rule.offersUseOn({ side: 'target', roll: { kind: 'attack', delivery } });
			expect(offers('melee')).toBe(true);
			expect(offers('ranged')).toBe(false);
		});

		it('gives the damage of a crit back, and a Wound doubles it', () => {
			expect(ruleOfType(file, 'damageBack')).toMatchObject({ onlyCrits: true, woundDoubles: true });
		});

		it('halves the damage of a crit only', () => {
			expect(ruleOfType(file, 'damageReduction')).toMatchObject({ mode: 'half', onlyCrits: true });
		});
	});

	it('gives each rule an id of its own', () => {
		const ids = [
			`${FEATURES}/the-cheat/the-cheat-subclasses/tools-of-the-scoundrel/heads-i-win-tails-you-lose.json`,
			`${FEATURES}/stormshifter/stormshifter-subclasses/circle-of-fang-and-claw/unleash-the-beast.json`,
			`${FEATURES}/shepherd/shepherd-subclasses/luminary-of-malice/deathbringers-touch.json`,
			`${FEATURES}/zephyr/zephyr-subclasses/way-of-pain/bring-the-pain.json`,
			`${FEATURES}/commander/weapon-mastery/slashing.json`,
			`${FEATURES}/commander/weapon-mastery/piercing.json`,
			'packs/magicItems/core/coreRules/gnatbane-weapon.json',
			'packs/spells/core/ice/shatter.json',
		].flatMap((file) => packRules(file).map((rule) => rule.id));
		expect(new Set(ids).size).toBe(ids.length);
		for (const id of ids) expect(String(id)).toMatch(/^[A-Za-z0-9]{16}$/);
	});
});
