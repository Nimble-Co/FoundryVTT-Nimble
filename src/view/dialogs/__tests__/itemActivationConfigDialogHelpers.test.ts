import { describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { readItem } from '../../../../tests/fixtures/packContent.js';
import {
	costDamageLine,
	damagePreviewsWithDice,
	extractDamageEffectsFromItem,
	extractVariableChargeSpends,
	previewRollData,
	spendButtonLabel,
} from '../itemActivationConfigDialogHelpers.js';

type Rule = Record<string, unknown> & { type: string };

// Driven through the real charge-pool helpers rather than fakes: the bounds this
// returns come from a rule and the pool state it resolves to, and a fake pool
// would stop proving they line up.
function createItem(rules: Rule[], storedCurrent?: number) {
	return {
		id: 'item-1',
		name: 'Flexible Feature',
		rules: new Map(rules.map((rule, index) => [String(index), rule])),
		flags:
			storedCurrent === undefined
				? {}
				: {
						[SYSTEM_ID]: {
							chargePools: {
								focus: { identifier: 'focus', current: storedCurrent, max: 10 },
							},
						},
					},
	};
}

function createActor(item: ReturnType<typeof createItem>) {
	return {
		type: 'character',
		system: { levelUpHistory: [] },
		items: { contents: [item], get: (id: string) => (item.id === id ? item : undefined) },
		flags: {},
		getRollData: vi.fn(() => ({})),
	} as unknown as Actor;
}

function createPoolRule(overrides: Record<string, unknown> = {}): Rule {
	return {
		type: 'chargePool',
		id: 'pool-rule',
		identifier: 'focus',
		label: 'Focus',
		scope: 'item',
		max: '10',
		initial: 'max',
		...overrides,
	};
}

function createConsumerRule(overrides: Record<string, unknown> = {}): Rule {
	return {
		type: 'chargeConsumer',
		id: 'consumer-rule',
		poolIdentifier: 'focus',
		poolScope: 'item',
		costMode: 'variable',
		cost: '1',
		maxCost: '',
		...overrides,
	};
}

function extract(rules: Rule[], storedCurrent?: number) {
	const item = createItem(rules, storedCurrent);
	return extractVariableChargeSpends(createActor(item), item as unknown as Item);
}

describe('extractVariableChargeSpends', () => {
	it('bounds the spend by the consumer cost and the pool remainder', () => {
		expect(extract([createPoolRule(), createConsumerRule()], 8)).toEqual([
			{ poolId: 'focus', label: 'Focus', minimum: 1, limit: 8 },
		]);
	});

	it('caps the spend at maxCost when that is lower than the remainder', () => {
		expect(extract([createPoolRule(), createConsumerRule({ maxCost: '3' })])[0].limit).toBe(3);
	});

	it('raises the minimum to the consumer cost', () => {
		expect(extract([createPoolRule(), createConsumerRule({ cost: '4' })])[0].minimum).toBe(4);
	});

	it('offers nothing when the pool cannot cover the minimum', () => {
		expect(extract([createPoolRule({ max: '3' }), createConsumerRule({ cost: '4' })])).toEqual([]);
	});

	it('ignores a fixed consumer', () => {
		expect(extract([createPoolRule(), createConsumerRule({ costMode: 'fixed' })])).toEqual([]);
	});

	it('leaves a hidden pool out, since it gates a feature rather than budgets one', () => {
		expect(extract([createPoolRule({ hidden: true }), createConsumerRule()])).toEqual([]);
	});

	it('reserves a same-pool fixed cost before bounding the spend', () => {
		// The fixed cost is taken later in the activation than the variable spend,
		// so an amount sized against the raw balance can empty the pool first and
		// leave the fixed cost unpaid.
		expect(
			extract([
				createPoolRule(),
				createConsumerRule({ id: 'fixed-rule', costMode: 'fixed', cost: '3' }),
				createConsumerRule(),
			])[0].limit,
		).toBe(7);
	});

	it('offers nothing when the fixed cost leaves less than the minimum', () => {
		expect(
			extract([
				createPoolRule({ max: '3' }),
				createConsumerRule({ id: 'fixed-rule', costMode: 'fixed', cost: '3' }),
				createConsumerRule(),
			]),
		).toEqual([]);
	});

	it('reserves nothing for a fixed cost on another pool', () => {
		expect(
			extract([
				createPoolRule(),
				createPoolRule({ id: 'ward-pool-rule', identifier: 'ward', label: 'Ward', max: '4' }),
				createConsumerRule({
					id: 'fixed-rule',
					poolIdentifier: 'ward',
					costMode: 'fixed',
					cost: '3',
				}),
				createConsumerRule(),
			])[0].limit,
		).toBe(10);
	});
});

describe('extractDamageEffectsFromItem', () => {
	function itemWithEffects(effects: unknown[]) {
		return { system: { activation: { effects } } } as unknown as Item;
	}

	it('reports nothing for an activation that deals no damage', () => {
		const healingOnly = [{ id: 'heal', type: 'healing', formula: '@spent' }];

		expect(extractDamageEffectsFromItem(itemWithEffects(healingOnly))).toEqual([]);
	});

	it('reports a top-level damage effect', () => {
		const effects = [{ id: 'atk', type: 'damage', formula: '1d8', damageType: 'slashing' }];

		expect(extractDamageEffectsFromItem(itemWithEffects(effects))).toEqual([
			{ formula: '1d8', damageType: 'slashing' },
		]);
	});
});

describe('the damage lines of the roll window', () => {
	const thunderfang = [
		{ formula: '1d4+@level', damageType: 'piercing' },
		{ formula: '(@pools.thunderfang.current)d4', damageType: 'lightning' },
		{ formula: '(@cost.mana)d8', damageType: 'lightning' },
	];
	const mana = (amount: number) => [
		{
			kind: 'mana' as const,
			amount,
			spend: { mode: 'variable' as const },
			beyond: 'notAllowed' as const,
		},
	];

	it('read the mana that the player chose as @cost', () => {
		expect(previewRollData({ level: 6 }, mana(2))).toMatchObject({ level: 6, cost: { mana: 2 } });
	});

	it('leave off a later step that throws no dice, and keep the first step', () => {
		const lines = (dice: number, chosen: number) =>
			damagePreviewsWithDice(
				thunderfang,
				previewRollData({ pools: { thunderfang: { current: dice } } }, mana(chosen)),
			).map(({ formula }) => formula);

		expect(lines(0, 2)).toEqual(['1d4+@level', '(@cost.mana)d8']);
		expect(lines(3, 0)).toEqual(['1d4+@level', '(@pools.thunderfang.current)d4']);
		expect(lines(0, 0)).toEqual(['1d4+@level']);
	});
});

describe('spendButtonLabel', () => {
	const hitDice = (amount: number) => ({ kind: 'hitDice', amount }) as never;

	it('names the Hit Dice the use spends', () => {
		expect(spendButtonLabel([hitDice(2), hitDice(1)])).toBe('Spend 3 Hit Dice');
		expect(spendButtonLabel([hitDice(1)])).toBe('Spend 1 Hit Die');
	});

	it('is empty when the use spends no Hit Dice', () => {
		expect(spendButtonLabel([hitDice(0)])).toBe('');
		expect(spendButtonLabel([{ kind: 'mana', amount: 2 } as never])).toBe('');
	});
});

describe('the roll window line of the damage that reads @cost', () => {
	const risingPhoenix = readItem(
		'packs/classFeatures/core/commander/commander-subclasses/spellblade/rising-phoenix.json',
	);
	const item = (system: object, effects: Array<{ _id: string }> = []) =>
		({ system, effects: new Map(effects.map((effect) => [effect._id, effect])) }) as never;
	const hitDice = (count: number) =>
		previewRollData({}, [
			{
				kind: 'hitDice' as const,
				amount: count,
				dice: { 10: count },
			},
		]);

	it('says the damage of Rising Phoenix and that each target is Smoldering', () => {
		expect(costDamageLine(item(risingPhoenix.system, risingPhoenix.effects), hitDice(3))).toBe(
			'Each target takes 3d10 Fire damage and is Smoldering.',
		);
	});

	it('says only the damage when no step gives the targets a condition', () => {
		const system = structuredClone(risingPhoenix.system);
		system.activation.effects = system.activation.effects.filter(
			(step: { type: string }) => step.type !== 'applyEffect',
		);
		expect(costDamageLine(item(system), hitDice(2))).toBe('Each target takes 2d10 Fire damage.');
	});

	it('says nothing for damage that does not read @cost', () => {
		const system = structuredClone(risingPhoenix.system);
		system.activation.effects[1].formula = '1d8';
		expect(costDamageLine(item(system, risingPhoenix.effects), hitDice(2))).toBe('');
	});
});

describe('a damage step that reads @cost, in the roll window', () => {
	const risingPhoenix = readItem(
		'packs/classFeatures/core/commander/commander-subclasses/spellblade/rising-phoenix.json',
	);
	const data = previewRollData({}, [{ kind: 'hitDice', amount: 2, dice: { 8: 2 } }]);
	const fire = (formula: string, nested = {}) => ({
		id: 'fire',
		type: 'damage',
		damageType: 'fire',
		formula,
		parentContext: null,
		parentNode: null,
		...nested,
	});
	const underASave = (step: object) => ({
		id: 'save',
		type: 'savingThrow',
		savingThrowType: 'dexterity',
		parentContext: null,
		parentNode: null,
		on: { failedSave: [{ ...step, parentContext: 'failedSave', parentNode: 'save' }] },
		sharedRolls: [],
	});
	/** The top line and the damage box, as the window shows them. */
	const lines = (effects: object[], itemEffects: Array<{ _id: string }> = []) => {
		const item = {
			system: { activation: { effects } },
			effects: new Map(itemEffects.map((effect) => [effect._id, effect])),
		} as never;
		return {
			top: costDamageLine(item, data),
			box: damagePreviewsWithDice(extractDamageEffectsFromItem(item), data).map(
				({ formula, damageType }) => `${damageType}: ${formula}`,
			),
		};
	};

	it('shows the damage of Rising Phoenix in the top line only', () => {
		expect(lines(risingPhoenix.system.activation.effects, risingPhoenix.effects)).toEqual({
			top: 'Each target takes 2d8 Fire damage and is Smoldering.',
			box: [],
		});
	});

	it('shows a step that throws its own dice in the damage box only', () => {
		expect(lines([fire('(@cost.hitDice)d8')])).toEqual({
			top: '',
			box: ['fire: (@cost.hitDice)d8'],
		});
	});

	it('shows a step under a save in the damage box only', () => {
		expect(lines([underASave(fire('@cost.hitDiceRoll'))])).toEqual({
			top: '',
			box: ['fire: @cost.hitDiceRoll'],
		});
	});

	it('shows what the player adds in the top line, and not on a later step in the damage box', () => {
		const effects = [fire('@cost.hitDiceRoll'), { ...fire('1d8'), id: 'cold', damageType: 'cold' }];
		const item = { system: { activation: { effects } }, effects: new Map() } as never;
		const [first, cold] = extractDamageEffectsFromItem(item);

		expect(costDamageLine(item, data, { ...first, formula: `${first.formula}+2` })).toBe(
			'Each target takes 2d8 + 2 Fire damage.',
		);
		expect(
			damagePreviewsWithDice([{ ...first, formula: `${first.formula}+2` }, cold], data),
		).toEqual([cold]);
	});
});
