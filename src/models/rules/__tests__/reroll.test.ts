import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chargePoolItem } from '../../../../tests/fixtures/pools.js';
import { Predicate } from '../../../etc/Predicate.js';
import { RerollRule } from '../reroll.js';

type Toggles = Record<string, boolean>;

const gameGlobal = globalThis as unknown as {
	game: { settings?: { get: (scope: string, key: string) => unknown } };
};

function setToggles(toggles: Toggles): void {
	gameGlobal.game.settings = { get: (_scope, key) => toggles[key] ?? true };
}

function makePoolItem(current: number) {
	return chargePoolItem({
		id: 'pool-item',
		name: 'Pocket Sand',
		identifier: 'sand',
		current,
		max: 2,
	});
}

function makeRule(
	config: Record<string, unknown> = {},
	options: {
		isEmbedded?: boolean;
		predicate?: (domain: Set<string>) => boolean;
		pool?: number;
		mana?: number;
	} = {},
) {
	const poolItem = options.pool === undefined ? null : makePoolItem(options.pool);
	const actor = {
		uuid: 'Actor.hero',
		type: 'character',
		flags: {},
		system: { resources: { mana: { current: options.mana ?? 0, max: 5 } } },
		getDomain: () => new Set<string>(['self:raging']),
		getRollData: () => ({ combatDie: 8, level: 3 }),
		items: {
			contents: poolItem ? [poolItem] : [],
			get: (id: string) => (poolItem && id === poolItem.id ? poolItem : undefined),
		},
	};
	const item = {
		isEmbedded: options.isEmbedded ?? true,
		actor,
		name: 'Pocket Sand',
		uuid: 'Actor.hero.Item.sand',
		getDomain: () => new Set<string>(),
	};

	const rule = new RerollRule({ type: 'reroll' } as never, {
		parent: item as unknown as foundry.abstract.DataModel.Any,
		strict: false,
	});
	Object.assign(rule, {
		rolls: ['attack'],
		usedBy: 'target',
		outcome: 'always',
		attackDelivery: 'any',
		automatic: false,
		discardedCritTriggers: false,
		rollModeChange: 0,
		primaryDieBonus: 0,
		extraDamage: '',
		chargePoolIdentifier: '',
		chargeCost: 1,
		manaCost: 0,
		woundCost: 0,
		heroicReaction: '',
		oncePerRoll: false,
		disabled: false,
		id: 'rule-1',
		label: '',
		saves: [],
		skills: [],
		abilities: [],
		reach: 0,
		die: 'wholeRoll',
		keep: 'new',
		...config,
	});
	Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
	const predicate = options.predicate;
	Object.defineProperty(rule, 'predicate', {
		get: () => (predicate ? { size: 1, test: predicate } : { size: 0 }),
		configurable: true,
	});
	return { rule, actor, item };
}

const TARGET_MELEE = { side: 'target', roll: { kind: 'attack', delivery: 'melee' } } as const;

describe('RerollRule', () => {
	it('lists the related stat in its tooltip', () => {
		expect(makeRule().rule.tooltipInfo()).toContain('relatedStat');
	});

	beforeEach(() => {
		setToggles({});
	});

	afterEach(() => {
		delete gameGlobal.game.settings;
	});

	describe('schema', () => {
		const schema = RerollRule.defineSchema() as unknown as Record<
			string,
			{
				initial?: unknown;
				choices?: Record<string, string>;
				min?: number;
				max?: number;
				integer?: boolean;
				element?: { choices?: Record<string, string> | (() => Record<string, string>) };
				options?: Record<string, unknown>;
				showWhen?: (data: Record<string, unknown>) => boolean;
			}
		>;

		it('defines every field with its default', () => {
			expect(schema.rolls?.initial).toEqual(['attack']);
			expect(schema.usedBy?.initial).toBe('roller');
			expect(schema.outcome?.initial).toBe('always');
			expect(schema.attackDelivery?.initial).toBe('any');
			expect(schema.automatic?.initial).toBe(false);
			expect(schema.discardedCritTriggers?.initial).toBe(false);
			expect(schema.rollModeChange?.initial).toBe(0);
			expect(schema.primaryDieBonus?.initial).toBe(0);
			expect(schema.extraDamage?.initial).toBe('');
			expect(schema.chargePoolIdentifier?.initial).toBe('');
			expect(schema.chargeCost?.initial).toBe(1);
			expect(schema.manaCost?.initial).toBe(0);
			expect(schema.woundCost?.initial).toBe(0);
			expect(schema.heroicReaction?.initial).toBe('');
			expect(schema.oncePerRoll?.initial).toBe(false);
			expect(schema.saves?.initial).toEqual([]);
			expect(schema.skills?.initial).toEqual([]);
			expect(schema.abilities?.initial).toEqual([]);
			expect(schema.reach?.initial).toBe(0);
			expect(schema.die?.initial).toBe('wholeRoll');
			expect(schema.keep?.initial).toBe('new');
			expect(schema.type?.initial).toBe('reroll');
		});

		it('keeps the base rule fields', () => {
			for (const field of ['disabled', 'id', 'identifier', 'label', 'predicate', 'priority']) {
				expect(schema).toHaveProperty(field);
			}
		});

		it('limits each choice field to its closed set', () => {
			expect(Object.keys(schema.usedBy?.choices ?? {})).toEqual(['roller', 'target', 'ally']);
			expect(Object.keys(schema.die?.choices ?? {})).toEqual([
				'wholeRoll',
				'primaryDie',
				'pickedDie',
			]);
			expect(Object.keys(schema.keep?.choices ?? {})).toEqual([
				'new',
				'rollerChooses',
				'ownerChooses',
			]);
			expect(Object.keys(schema.outcome?.choices ?? {})).toEqual([
				'always',
				'hit',
				'criticalHit',
				'nonCriticalHit',
				'miss',
				'failed',
			]);
			expect(Object.keys(schema.attackDelivery?.choices ?? {})).toEqual(['any', 'melee', 'ranged']);
			expect(Object.keys(schema.heroicReaction?.choices ?? {})).toEqual([
				'',
				'defend',
				'interpose',
				'opportunityAttack',
				'help',
			]);
			expect(schema.outcome?.choices?.nonCriticalHit).toBe(
				'NIMBLE.rules.reroll.outcome.choices.nonCriticalHit',
			);
			expect(schema.heroicReaction?.choices?.['']).toBe(
				'NIMBLE.rules.reroll.heroicReaction.choices.none',
			);
		});

		it('offers attacks, saves, skill checks and ability checks as rolls', () => {
			expect(schema.rolls?.element?.choices).toEqual({
				attack: 'NIMBLE.rules.reroll.rolls.choices.attack',
				save: 'NIMBLE.rules.reroll.rolls.choices.save',
				skillCheck: 'NIMBLE.rules.reroll.rolls.choices.skillCheck',
				abilityCheck: 'NIMBLE.rules.reroll.rolls.choices.abilityCheck',
			});
		});

		it.each([
			['saves', () => CONFIG.NIMBLE.savingThrows],
			['skills', () => CONFIG.NIMBLE.skills],
			['abilities', () => CONFIG.NIMBLE.abilityScores],
		] as const)('picks %s from the system keys', (name, keys) => {
			const choices = schema[name]?.element?.choices;
			const resolved = typeof choices === 'function' ? choices() : choices;
			expect(Object.keys(resolved ?? {})).toEqual(Object.keys(keys()));
		});

		it.each([
			['saves', 'save'],
			['skills', 'skillCheck'],
			['abilities', 'abilityCheck'],
		])('shows %s only when %s is among the rolls', (name, kind) => {
			const showWhen = schema[name]?.options?.showWhen as (
				data: Record<string, unknown>,
			) => boolean;
			expect(showWhen({ rolls: ['attack', kind] })).toBe(true);
			expect(showWhen({ rolls: ['attack'] })).toBe(false);
			expect(showWhen({})).toBe(false);
		});

		it('shows oncePerRoll for every roll, because it limits a save or a check too', () => {
			expect(schema.oncePerRoll?.options?.showWhen).toBeUndefined();
		});

		it.each(['attackDelivery', 'primaryDieBonus', 'extraDamage'])(
			'shows %s only when attack is among the rolls',
			(name) => {
				const showWhen = schema[name]?.options?.showWhen as (
					data: Record<string, unknown>,
				) => boolean;
				expect(showWhen({ rolls: ['save', 'attack'] })).toBe(true);
				expect(showWhen({ rolls: ['save'] })).toBe(false);
			},
		);

		it('shows outcome for every roll, because failed reads a save or a check', () => {
			expect(schema.outcome?.options?.showWhen).toBeUndefined();
		});

		it('bounds the numbers', () => {
			expect(schema.rollModeChange).toMatchObject({ min: -1, max: 1, integer: true });
			expect(schema.chargeCost).toMatchObject({ min: 1, integer: true });
			expect(schema.manaCost).toMatchObject({ min: 0, integer: true });
			expect(schema.woundCost).toMatchObject({ min: 0, integer: true });
			expect(schema.reach).toMatchObject({ min: 0, integer: true });
		});

		it('asks for a Reach only for an ally', () => {
			const showWhen = schema.reach?.showWhen;
			expect(showWhen?.({ usedBy: 'ally' })).toBe(true);
			expect(showWhen?.({ usedBy: 'roller' })).toBe(false);
			expect(showWhen?.({ usedBy: 'target' })).toBe(false);
		});

		it('offers Rerolls by itself only when nobody has a choice to make', () => {
			const showWhen = schema.automatic?.showWhen;
			const plain = { usedBy: 'target', die: 'wholeRoll', keep: 'new' };
			expect(showWhen?.(plain)).toBe(true);
			expect(showWhen?.({ ...plain, die: 'primaryDie' })).toBe(true);
			expect(showWhen?.({ ...plain, usedBy: 'ally' })).toBe(false);
			expect(showWhen?.({ ...plain, die: 'pickedDie' })).toBe(false);
			expect(showWhen?.({ ...plain, keep: 'rollerChooses' })).toBe(false);
			expect(showWhen?.({ ...plain, keep: 'ownerChooses' })).toBe(false);
		});

		it('shows charges per use only when a charge pool is named', () => {
			const showWhen = schema.chargeCost?.showWhen;
			expect(showWhen?.({ chargePoolIdentifier: 'sand' })).toBe(true);
			expect(showWhen?.({ chargePoolIdentifier: '  ' })).toBe(false);
			expect(showWhen?.({})).toBe(false);
		});

		it('asks about a discarded crit only when the first roll can be a crit', () => {
			const showWhen = schema.discardedCritTriggers?.showWhen;
			const attack = ['attack'];
			expect(showWhen?.({ rolls: attack, outcome: 'criticalHit' })).toBe(true);
			expect(showWhen?.({ rolls: attack, outcome: 'hit' })).toBe(true);
			expect(showWhen?.({ rolls: attack, outcome: 'always' })).toBe(true);
			expect(showWhen?.({ rolls: attack, outcome: 'nonCriticalHit' })).toBe(false);
			expect(showWhen?.({ rolls: attack, outcome: 'miss' })).toBe(false);
			expect(showWhen?.({ rolls: ['save'], outcome: 'always' })).toBe(false);
		});

		it('labels every field for the rules builder', () => {
			for (const [name, field] of Object.entries(schema)) {
				if (
					[
						'disabled',
						'id',
						'identifier',
						'label',
						'predicate',
						'priority',
						'type',
						'suppressActivationCard',
					].includes(name)
				)
					continue;
				const options = (field.options ?? field) as { label?: string; hint?: string };
				expect(options.label, name).toBe(`NIMBLE.rules.reroll.${name}.label`);
				const hint = ['saves', 'skills', 'abilities'].includes(name)
					? 'NIMBLE.rules.reroll.noneMeansAny'
					: `NIMBLE.rules.reroll.${name}.hint`;
				expect(options.hint, name).toBe(name === 'rolls' ? undefined : hint);
			}
		});

		it('sits in the triggers group with a description', () => {
			expect(RerollRule.group).toBe('triggers');
			expect(RerollRule.description).toBe('NIMBLE.rules.reroll.description');
		});
	});

	describe('offersUseOn', () => {
		it('offers to the side and delivery it names', () => {
			const { rule } = makeRule({ attackDelivery: 'melee' });
			expect(rule.offersUseOn(TARGET_MELEE)).toBe(true);
		});

		it('does not offer from an item that is not on an actor', () => {
			const { rule } = makeRule({}, { isEmbedded: false });
			expect(rule.offersUseOn(TARGET_MELEE)).toBe(false);
		});

		it('offers as this item only on an attack an ability makes with its item as the weapon', () => {
			const { rule } = makeRule({ usedBy: 'roller', thisItemOnly: true });
			const attack = (roll: Record<string, unknown>) => ({
				side: 'roller' as const,
				roll: { kind: 'attack' as const, delivery: 'melee' as const, ...roll },
			});

			expect(
				rule.offersUseOn(
					attack({ itemUuid: 'Actor.hero.Item.shot', weaponUuid: 'Actor.hero.Item.sand' }),
				),
			).toBe(true);
			expect(
				rule.offersUseOn(
					attack({ itemUuid: 'Actor.hero.Item.shot', weaponUuid: 'Actor.hero.Item.bow' }),
				),
			).toBe(false);
		});

		it('does not offer as this item only from an effect that has no item', () => {
			const globals = globalThis as { fromUuidSync?: unknown };
			const previous = globals.fromUuidSync;
			globals.fromUuidSync = () => null;
			try {
				const { rule, actor } = makeRule({ attackDelivery: 'melee', thisItemOnly: true });
				Object.setPrototypeOf(actor, Actor.prototype);
				const effect = {
					documentName: 'ActiveEffect',
					uuid: 'Actor.hero.ActiveEffect.e',
					parent: actor,
					target: actor,
					origin: null,
				};
				Object.defineProperty(rule, 'parent', { get: () => effect, configurable: true });

				expect(rule.offersUseOn(TARGET_MELEE)).toBe(false);
			} finally {
				globals.fromUuidSync = previous;
			}
		});

		it('does not offer while disabled', () => {
			const { rule } = makeRule({ disabled: true });
			expect(rule.offersUseOn(TARGET_MELEE)).toBe(false);
		});

		it('offers only while the predicate passes', () => {
			const passing = makeRule({}, { predicate: (domain) => domain.has('self:raging') });
			const failing = makeRule({}, { predicate: (domain) => domain.has('self:dying') });
			expect(passing.rule.offersUseOn(TARGET_MELEE)).toBe(true);
			expect(failing.rule.offersUseOn(TARGET_MELEE)).toBe(false);
		});

		it('does not offer to the other side', () => {
			const { rule } = makeRule({ usedBy: 'roller' });
			expect(rule.offersUseOn(TARGET_MELEE)).toBe(false);
			expect(
				rule.offersUseOn({ side: 'roller', roll: { kind: 'attack', delivery: 'melee' } }),
			).toBe(true);
		});

		describe('only when the other creature is', () => {
			const creature = (...tags: string[]) => ({ getTargetDomain: () => new Set(tags) });
			const otherCreature = (raw: Record<string, unknown>) => ({
				otherCreature: new Predicate(raw as never),
			});

			it('offers with no other creature when the field is empty', () => {
				const { rule } = makeRule();
				expect(rule.offersUseOn({ ...TARGET_MELEE, other: null })).toBe(true);
			});

			it("tests the other creature's target tags", () => {
				const { rule } = makeRule(otherCreature({ target: 'distracted' }));
				expect(rule.offersUseOn({ ...TARGET_MELEE, other: creature('target:distracted') })).toBe(
					true,
				);
				expect(rule.offersUseOn({ ...TARGET_MELEE, other: creature('target:prone') })).toBe(false);
			});

			it("tests the other creature's target tags for an ally too", () => {
				const { rule } = makeRule({ usedBy: 'ally', ...otherCreature({ target: 'distracted' }) });
				const allyMelee = { ...TARGET_MELEE, side: 'ally' } as const;
				expect(rule.offersUseOn({ ...allyMelee, other: creature('target:distracted') })).toBe(true);
				expect(rule.offersUseOn({ ...allyMelee, other: creature('target:prone') })).toBe(false);
			});

			it('does not offer on a roll with no other creature', () => {
				const { rule } = makeRule(otherCreature({ target: 'distracted' }));
				expect(rule.offersUseOn({ ...TARGET_MELEE, other: null })).toBe(false);
				expect(rule.offersUseOn(TARGET_MELEE)).toBe(false);
			});

			it('sees the marks the owner put on the other creature', () => {
				const { rule, actor } = makeRule(otherCreature({ target: 'exploit-weakness' }));
				const marked = { uuid: 'Actor.ogre', getTargetDomain: () => new Set<string>() };
				const unmarked = { uuid: 'Actor.goblin', getTargetDomain: () => new Set<string>() };
				Object.assign(actor, {
					getFlag: () => ({
						'exploit-weakness': [{ actorUuid: 'Actor.ogre', tokenUuid: null, name: 'Ogre' }],
					}),
				});
				expect(rule.offersUseOn({ ...TARGET_MELEE, other: marked })).toBe(true);
				expect(rule.offersUseOn({ ...TARGET_MELEE, other: unmarked })).toBe(false);
			});

			it("also sees the owner's own tags, but not the owner's target tags", () => {
				const { rule, actor } = makeRule(
					otherCreature({ $or: ['target:distracted', 'self:raging'] }),
				);
				expect(rule.offersUseOn({ ...TARGET_MELEE, other: creature() })).toBe(true);
				actor.getDomain = () => new Set(['target:distracted']);
				expect(rule.offersUseOn({ ...TARGET_MELEE, other: creature() })).toBe(false);
			});
		});

		describe('the note on the card', () => {
			const creature = (...tags: string[]) => ({ getTargetDomain: () => new Set(tags) });

			it('gives no note when the rule has none', () => {
				const { rule } = makeRule();
				expect(rule.cardHintFor({ ...TARGET_MELEE, other: creature() })).toBe('');
			});

			it('gives the note on every roll when nothing limits it', () => {
				const { rule } = makeRule({ cardHint: 'Your 2nd miss this round' });
				expect(rule.cardHintFor({ ...TARGET_MELEE, other: null })).toBe('Your 2nd miss this round');
			});

			it('gives the note only when its tags match, as the other creature test sees them', () => {
				const { rule, actor } = makeRule({
					cardHint: 'With a blade',
					cardHintWhen: new Predicate({ $and: ['feature:supreme-execution'] } as never),
				});
				expect(rule.cardHintFor({ ...TARGET_MELEE, other: creature() })).toBe('');
				actor.getDomain = () => new Set(['feature:supreme-execution']);
				expect(rule.cardHintFor({ ...TARGET_MELEE, other: creature() })).toBe('With a blade');
			});
		});

		it('filters on how the attack is delivered', () => {
			const { rule } = makeRule({ attackDelivery: 'ranged' });
			expect(rule.offersUseOn(TARGET_MELEE)).toBe(false);
			expect(
				rule.offersUseOn({ side: 'target', roll: { kind: 'attack', delivery: 'ranged' } }),
			).toBe(true);
			expect(rule.offersUseOn({ side: 'target', roll: { kind: 'attack', delivery: null } })).toBe(
				false,
			);
		});

		it('does not offer when attacks are not among its rolls', () => {
			const { rule } = makeRule({ rolls: [] });
			expect(rule.offersUseOn(TARGET_MELEE)).toBe(false);
		});

		it('does not offer on a check while only attacks are among its rolls', () => {
			const { rule } = makeRule({ usedBy: 'roller' });
			expect(rule.offersUseOn({ side: 'roller', roll: { kind: 'save', key: 'will' } })).toBe(false);
		});

		describe('on a check', () => {
			const save = (key: string) => ({
				side: 'roller' as const,
				roll: { kind: 'save', key } as const,
			});

			it('offers any save when no save is picked', () => {
				const { rule } = makeRule({ usedBy: 'roller', rolls: ['save'] });
				expect(rule.offersUseOn(save('will'))).toBe(true);
				expect(rule.offersUseOn(save('strength'))).toBe(true);
			});

			it.each([
				['save', 'saves', 'intelligence', 'will'],
				['skillCheck', 'skills', 'arcana', 'stealth'],
				['abilityCheck', 'abilities', 'dexterity', 'strength'],
			] as const)('offers a %s only on the %s picked', (kind, list, picked, other) => {
				const { rule } = makeRule({ usedBy: 'roller', rolls: [kind], [list]: [picked, 'lore'] });
				expect(rule.offersUseOn({ side: 'roller', roll: { kind, key: picked } })).toBe(true);
				expect(rule.offersUseOn({ side: 'roller', roll: { kind, key: other } })).toBe(false);
			});

			it('filters each check kind with its own list only', () => {
				const { rule } = makeRule({
					usedBy: 'roller',
					rolls: ['save', 'skillCheck'],
					skills: ['arcana'],
				});
				expect(rule.offersUseOn(save('will'))).toBe(true);
			});

			it('does not offer a check kind that is not among its rolls', () => {
				const { rule } = makeRule({ usedBy: 'roller', rolls: ['attack', 'save'] });
				const skill = { side: 'roller', roll: { kind: 'skillCheck', key: 'arcana' } } as const;
				expect(rule.offersUseOn(skill)).toBe(false);
			});

			it('offers a check to an ally', () => {
				const { rule } = makeRule({ usedBy: 'ally', rolls: ['save'] });
				expect(rule.offersUseOn({ side: 'ally', roll: { kind: 'save', key: 'will' } })).toBe(true);
			});

			it('never offers a check to the target side', () => {
				const { rule } = makeRule({ usedBy: 'target', rolls: ['save'] });
				expect(rule.offersUseOn({ side: 'target', roll: { kind: 'save', key: 'will' } })).toBe(
					false,
				);
			});

			it('ignores the attack type on a check', () => {
				const { rule } = makeRule({ usedBy: 'roller', rolls: ['save'], attackDelivery: 'ranged' });
				expect(rule.offersUseOn(save('dexterity'))).toBe(true);
			});

			it('does not offer on an attack when attack is not among its rolls', () => {
				const { rule } = makeRule({ usedBy: 'roller', rolls: ['save'] });
				const attack = { side: 'roller', roll: { kind: 'attack', delivery: 'melee' } } as const;
				expect(rule.offersUseOn(attack)).toBe(false);
			});

			it('still needs the cost to be payable', () => {
				const { rule } = makeRule(
					{ usedBy: 'roller', rolls: ['save'], chargePoolIdentifier: 'sand' },
					{ pool: 0 },
				);
				expect(rule.offersUseOn(save('will'))).toBe(false);
			});
		});

		it('is hidden while its charge pool is empty, and shown with charges left', () => {
			expect(
				makeRule({ chargePoolIdentifier: 'sand' }, { pool: 0 }).rule.offersUseOn(TARGET_MELEE),
			).toBe(false);
			expect(
				makeRule({ chargePoolIdentifier: 'sand' }, { pool: 1 }).rule.offersUseOn(TARGET_MELEE),
			).toBe(true);
			expect(
				makeRule({ chargePoolIdentifier: 'sand', chargeCost: 2 }, { pool: 1 }).rule.offersUseOn(
					TARGET_MELEE,
				),
			).toBe(false);
		});

		it('is hidden without the mana it costs', () => {
			expect(makeRule({ manaCost: 2 }, { mana: 1 }).rule.offersUseOn(TARGET_MELEE)).toBe(false);
			expect(makeRule({ manaCost: 2 }, { mana: 2 }).rule.offersUseOn(TARGET_MELEE)).toBe(true);
		});

		it('shows at zero charges while resource spending automation is off', () => {
			setToggles({ 'automation.resourceSpending': false });
			const { rule } = makeRule({ chargePoolIdentifier: 'sand', manaCost: 3 }, { pool: 0 });
			expect(rule.offersUseOn(TARGET_MELEE)).toBe(true);
		});

		it('lets two rules on one actor offer side by side', () => {
			const { rule: first, actor } = makeRule({ id: 'a' });
			const { rule: second } = makeRule({ id: 'b' });
			Object.defineProperty(second, 'parent', {
				get: () => ({ ...first.item, actor }),
				configurable: true,
			});
			expect([first, second].filter((r) => r.offersUseOn(TARGET_MELEE))).toHaveLength(2);
		});
	});

	describe('rerollsByItself', () => {
		it('follows the automatic field when nobody has a choice to make', () => {
			expect(makeRule({ automatic: true }).rule.rerollsByItself).toBe(true);
			expect(makeRule({ automatic: false }).rule.rerollsByItself).toBe(false);
			expect(makeRule({ automatic: true, die: 'primaryDie' }).rule.rerollsByItself).toBe(true);
		});

		it('never rerolls by itself for an ally, a picked die or a choice of result', () => {
			expect(makeRule({ automatic: true, usedBy: 'ally' }).rule.rerollsByItself).toBe(false);
			expect(makeRule({ automatic: true, die: 'pickedDie' }).rule.rerollsByItself).toBe(false);
			expect(makeRule({ automatic: true, keep: 'rollerChooses' }).rule.rerollsByItself).toBe(false);
		});
	});

	describe('rollUseCost', () => {
		it('collects the cost fields with safe numbers', () => {
			const { rule } = makeRule({
				chargePoolIdentifier: 'sand',
				chargeCost: 0,
				manaCost: -1,
				woundCost: 1,
				heroicReaction: 'defend',
				actionCost: 4,
			});
			expect(rule.rollUseCost).toEqual({
				chargePoolIdentifier: 'sand',
				chargeCost: 1,
				manaCost: 0,
				woundCost: 1,
				heroicReaction: 'defend',
				actionCost: 1,
			});
		});
	});

	describe('rerollChanges', () => {
		it('resolves the extra damage against the owner of the rule', () => {
			const replaceFormulaData = vi.fn((formula: string, data: Record<string, number>) =>
				formula.replace('@combatDie', String(data.combatDie)),
			);
			const rollGlobal = globalThis as unknown as { Roll: { replaceFormulaData?: unknown } };
			const previous = rollGlobal.Roll.replaceFormulaData;
			rollGlobal.Roll.replaceFormulaData = replaceFormulaData;
			try {
				const { rule } = makeRule({
					rollModeChange: -1,
					primaryDieBonus: 1,
					extraDamage: '1d@combatDie',
				});
				expect(rule.rerollChanges('attack')).toEqual({
					rollModeChange: -1,
					primaryDieBonus: 1,
					extraDamage: '1d8',
				});
				expect(replaceFormulaData).toHaveBeenCalledWith(
					'1d@combatDie',
					{ combatDie: 8, level: 3, stacks: 1 },
					{ missing: '0' },
				);
			} finally {
				rollGlobal.Roll.replaceFormulaData = previous;
			}
		});

		it('drops the attack changes from a rule that rerolls no attack', () => {
			const { rule } = makeRule({
				rolls: ['save'],
				rollModeChange: 1,
				primaryDieBonus: 2,
				extraDamage: '1d6',
			});
			expect(rule.rerollChanges('attack')).toEqual({
				rollModeChange: 1,
				primaryDieBonus: 0,
				extraDamage: '',
			});
		});

		it('drops the attack changes when the roll is a check, also for a rule with Attack', () => {
			const { rule } = makeRule({
				rolls: ['attack', 'save'],
				rollModeChange: 1,
				primaryDieBonus: 2,
				extraDamage: '1d6',
			});
			expect(rule.rerollChanges('save')).toEqual({
				rollModeChange: 1,
				primaryDieBonus: 0,
				extraDamage: '',
			});
		});

		it('gives no changes for a rule that rerolls one die, which hides the change fields', () => {
			const { rule } = makeRule({
				die: 'pickedDie',
				rollModeChange: 1,
				primaryDieBonus: 2,
				extraDamage: '1d6',
			});
			expect(rule.rerollChanges('attack')).toEqual({
				rollModeChange: 0,
				primaryDieBonus: 0,
				extraDamage: '',
			});
		});

		it('leaves the extra damage empty when none is set', () => {
			const { rule } = makeRule();
			expect(rule.rerollChanges('attack')).toEqual({
				rollModeChange: 0,
				primaryDieBonus: 0,
				extraDamage: '',
			});
		});
	});
});

describe('RerollRule outcome failed, on a check card', () => {
	const SAVE = { kind: 'save', key: 'strength' } as const;
	const onCard = (rule: RerollRule, result: 'failed' | 'succeeded' | null) =>
		rule.offersUseOn({
			side: 'roller',
			roll: SAVE,
			card: { total: 7, changes: [], roller: null, result },
		});

	it('shows on a known failure and with no result, and hides on a known success', () => {
		const { rule } = makeRule({ rolls: ['save'], usedBy: 'roller', outcome: 'failed' });
		expect(onCard(rule, 'failed')).toBe(true);
		expect(onCard(rule, null)).toBe(true);
		expect(onCard(rule, 'succeeded')).toBe(false);
	});

	it('comes back when the result changes, and shows when the entry is stamped', () => {
		const { rule } = makeRule({ rolls: ['save'], usedBy: 'roller', outcome: 'failed' });
		expect(onCard(rule, 'succeeded')).toBe(false);
		expect(onCard(rule, 'failed')).toBe(true);
		expect(rule.offersUseOn({ side: 'roller', roll: SAVE })).toBe(true);
	});

	it('leaves a rule for any result alone', () => {
		const { rule } = makeRule({ rolls: ['save'], usedBy: 'roller', outcome: 'always' });
		expect(onCard(rule, 'succeeded')).toBe(true);
	});
});

describe('RerollRule relatedStat', () => {
	const attack = (stats: string[]) => ({ kind: 'attack', delivery: 'melee', stats }) as const;

	it('limits the rule to the save, the skills and the attacks of that stat', () => {
		const { rule } = makeRule({
			rolls: ['attack', 'save', 'skillCheck', 'abilityCheck'],
			usedBy: 'roller',
			relatedStat: 'strength',
		});
		const offered = (roll: Parameters<RerollRule['offersUseOn']>[0]['roll']) =>
			rule.offersUseOn({ side: 'roller', roll });
		expect(offered({ kind: 'save', key: 'strength' })).toBe(true);
		expect(offered({ kind: 'save', key: 'will' })).toBe(false);
		expect(offered({ kind: 'skillCheck', key: 'might' })).toBe(true);
		expect(offered({ kind: 'skillCheck', key: 'stealth' })).toBe(false);
		expect(offered({ kind: 'abilityCheck', key: 'strength' })).toBe(true);
		expect(offered(attack(['strength']))).toBe(true);
		expect(offered(attack(['dexterity']))).toBe(false);
		expect(offered(attack([]))).toBe(false);
	});

	it('empty is any roll', () => {
		const { rule } = makeRule({ rolls: ['attack', 'save'], usedBy: 'roller', relatedStat: '' });
		expect(rule.offersUseOn({ side: 'roller', roll: { kind: 'save', key: 'will' } })).toBe(true);
		expect(rule.offersUseOn({ side: 'roller', roll: attack([]) })).toBe(true);
	});
});

describe('RerollRule useAnotherStat', () => {
	const schema = RerollRule.defineSchema() as unknown as Record<
		string,
		{ initial?: unknown; options?: { showWhen?: (data: Record<string, unknown>) => boolean } }
	>;

	it('is off by default, and asked only for a reroll of the whole roll', () => {
		expect(schema.useAnotherStat?.initial).toBe(false);
		const shows = schema.useAnotherStat?.options?.showWhen;
		expect(shows?.({ die: 'wholeRoll' })).toBe(true);
		expect(shows?.({ die: 'pickedDie' })).toBe(false);
	});

	it('counts only for a reroll of the whole roll', () => {
		expect(makeRule({ useAnotherStat: true, die: 'wholeRoll' }).rule.usesAnotherStat).toBe(true);
		expect(makeRule({ useAnotherStat: true, die: 'primaryDie' }).rule.usesAnotherStat).toBe(false);
		expect(makeRule({ useAnotherStat: false, die: 'wholeRoll' }).rule.usesAnotherStat).toBe(false);
	});

	it('gives no row on an attack with no stat in its formula', () => {
		const { rule } = makeRule({
			rolls: ['attack'],
			usedBy: 'roller',
			useAnotherStat: true,
			die: 'wholeRoll',
		});
		const roll = (stats: string[]) => ({ kind: 'attack', delivery: 'melee', stats }) as const;
		expect(rule.offersUseOn({ side: 'roller', roll: roll(['strength']) })).toBe(true);
		expect(rule.offersUseOn({ side: 'roller', roll: roll([]) })).toBe(false);
	});

	it('never rerolls by itself: the player has a choice', () => {
		const { rule } = makeRule({
			automatic: true,
			useAnotherStat: true,
			usedBy: 'roller',
			die: 'wholeRoll',
			keep: 'new',
		});
		expect(rule.rerollsByItself).toBe(false);
	});
});
