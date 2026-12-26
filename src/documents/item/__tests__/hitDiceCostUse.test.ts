import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { heroActorStub } from '../../../../tests/fixtures/itemActivation.js';
import { testDependencies } from '../../../managers/ItemActivationManager.js';
import { ResourceCostRule } from '../../../models/rules/resourceCost.js';
import { NimbleFeatureItem } from '../feature.js';

type Globals = Record<string, any>;
const globals = globalThis as Globals;

interface StoredDice {
	current: number;
	temporary?: number;
}

interface HeroOptions {
	/** Class levels by die size. */
	levels: Record<number, number>;
	hitDice: Record<number, StoredDice>;
	maximizeHitDice?: boolean;
}

function hero({ levels, hitDice, maximizeHitDice = false }: HeroOptions) {
	const actor = heroActorStub({ rollData: () => ({ strength: 2 }) });
	Object.assign(actor.system.attributes, {
		hitDice: structuredClone(hitDice),
		bonusHitDice: [],
		hitDiceSizeBonus: 0,
		...(maximizeHitDice ? { maximizeHitDice: true } : {}),
	});
	Object.assign(actor, {
		classes: Object.fromEntries(
			Object.entries(levels).map(([size, level]) => [
				`class-d${size}`,
				{ system: { hitDieSize: Number(size), classLevel: level } },
			]),
		),
	});
	return actor;
}

type Hero = ReturnType<typeof hero>;

interface HitDiceCostOptions {
	id?: string;
	min?: string;
	max?: string;
	fieldRestMaximize?: boolean;
}

function hitDiceRule(item: object, options: HitDiceCostOptions = {}) {
	const rule = new ResourceCostRule({ type: 'resourceCost' } as never, { strict: false });
	Object.assign(rule, {
		id: options.id ?? 'cost',
		type: 'resourceCost',
		disabled: false,
		kind: 'hitDice',
		amount: '1',
		spendMode: 'fixed',
		hitDiceMin: options.min ?? '1',
		hitDiceMax: options.max ?? '',
		beyond: 'notAllowed',
		fieldRestMaximize: options.fieldRestMaximize ?? false,
	});
	Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
	Object.defineProperty(rule, 'predicate', {
		get: () => ({ size: 0, test: () => true }),
		configurable: true,
	});
	return rule;
}

const HEAL = {
	id: 'heal',
	type: 'healing',
	healingType: 'healing',
	formula: '@cost.hitDiceRoll + @cost.hitDice * @strength',
};

function infuseStrength(actor: Hero, options: HitDiceCostOptions = {}) {
	const item = Object.assign(Object.create(NimbleFeatureItem.prototype), {
		id: 'infuse',
		uuid: 'Item.infuse',
		name: 'Infuse Strength',
		img: 'icon.webp',
		permission: 3,
		tags: new Set<string>(),
		actor,
		type: 'feature',
		system: { activation: { effects: [HEAL] }, description: '', class: '' },
		getDomain: () => new Set<string>(),
		_createActivationCard: vi.fn(async () => null),
		prepareChatCardData: vi.fn(async () => ({})),
	});
	item.rules = new Map([['cost', hitDiceRule(item, options)]]);
	return item;
}

function cardOf(item: { _createActivationCard: ReturnType<typeof vi.fn> }) {
	return item._createActivationCard.mock.calls[0]?.[0] as
		| { system: Record<string, unknown> }
		| undefined;
}

function storedHitDice(actor: Hero) {
	return (actor.system.attributes as unknown as { hitDice: Record<number, StoredDice> }).hitDice;
}

/** Each die of the Hit Dice roll lands on `face`, or on its max when maximized. */
function hitDiceLandOn(face: number) {
	vi.mocked(Roll).mockImplementation(((formula: string, data?: object) => {
		if (!/^\d+d\d+( \+ \d+d\d+)*$/.test(formula)) return undefined;
		const dice = [...formula.matchAll(/(\d+)d(\d+)/g)].map(([, count, size]) => ({
			count: Number(count),
			size: Number(size),
		}));
		const roll = {
			formula,
			data,
			total: undefined as number | undefined,
			evaluate: async ({ maximize = false } = {}) => {
				roll.total = dice.reduce(
					(sum, { count, size }) => sum + count * (maximize ? size : face),
					0,
				);
				return roll;
			},
			evaluateSync: () => roll,
		};
		return roll;
	}) as never);
}

function healingRollData() {
	return vi.mocked(Roll).mock.calls.find(([formula]) => formula === HEAL.formula)?.[1] as
		| { cost?: Record<string, unknown> }
		| undefined;
}

const dialog = {
	result: { rollMode: 0 } as Record<string, unknown> | null,
	opened: [] as Array<Record<string, unknown>>,
	/** What changes on the hero while the window is open. */
	whileOpen: null as (() => void) | null,
};

function FakeActivationDialog(_actor: unknown, _item: unknown, _title: string, data: object) {
	dialog.opened.push(data as Record<string, unknown>);
	dialog.whileOpen?.();
	return { render: async () => undefined, promise: Promise.resolve(dialog.result) };
}

function setResourceSpending(on: boolean): void {
	globals.game.settings = {
		get: (_scope: string, key: string) => (key === 'automation.resourceSpending' ? on : false),
	};
}

function notices(): string[] {
	return vi.mocked(ui.notifications!.error).mock.calls.map(([message]) => String(message));
}

let saved: Record<string, unknown>;

beforeEach(() => {
	saved = {
		settings: globals.game.settings,
		ItemActivationConfigDialog: testDependencies.ItemActivationConfigDialog,
	};
	dialog.result = { rollMode: 0 };
	dialog.opened = [];
	dialog.whileOpen = null;
	testDependencies.ItemActivationConfigDialog = FakeActivationDialog as never;
	setResourceSpending(true);
	(Hooks.call as ReturnType<typeof vi.fn>).mockReturnValue(true);
	globals.ChatMessage.getSpeaker = vi.fn(() => ({}));
	globals.CONST.CHAT_MESSAGE_STYLES = { OTHER: 0 };
	globals.CONFIG.sounds = { dice: 'dice' };
	vi.mocked(ui.notifications!.error).mockClear();
	hitDiceLandOn(5);
});

afterEach(() => {
	globals.game.settings = saved.settings;
	testDependencies.ItemActivationConfigDialog = saved.ItemActivationConfigDialog as never;
	vi.mocked(Roll).mockReset();
});

describe('using a feature with a Hit Dice cost', () => {
	it('spends the picked Hit Dice, temporary dice first, and the card shows the roll', async () => {
		const actor = hero({ levels: { 8: 6 }, hitDice: { 8: { current: 6, temporary: 1 } } });
		const item = infuseStrength(actor);
		dialog.result = { rollMode: 0, resourceAmounts: { 'cost:d8': 2 } };

		await item.activate();

		expect(storedHitDice(actor)[8]).toEqual({ current: 4, temporary: 0 });
		expect(cardOf(item)?.system.costs).toEqual([
			{ kind: 'hitDice', amount: 2, source: 'Infuse Strength', roll: '2d8', rolled: 10 },
		]);
	});

	it("gives the count and the sum of the dice to the item's formulas as @cost", async () => {
		const actor = hero({ levels: { 8: 6 }, hitDice: { 8: { current: 6 } } });
		const item = infuseStrength(actor);
		dialog.result = { rollMode: 0, resourceAmounts: { 'cost:d8': 3 } };

		await item.activate();

		expect(healingRollData()?.cost).toMatchObject({ hitDice: 3, hitDiceRoll: 15 });
	});

	it('picks from each size for a multiclass hero and rolls all the dice once', async () => {
		const actor = hero({
			levels: { 10: 3, 6: 2 },
			hitDice: { 10: { current: 3 }, 6: { current: 2, temporary: 1 } },
		});
		const item = infuseStrength(actor);
		dialog.result = { rollMode: 0, resourceAmounts: { 'cost:d10': 1, 'cost:d6': 2 } };

		await item.activate();

		expect(storedHitDice(actor)).toEqual({
			10: { current: 2, temporary: 0 },
			6: { current: 0, temporary: 0 },
		});
		expect(vi.mocked(Roll).mock.calls.filter(([formula]) => formula === '1d10 + 2d6')).toHaveLength(
			1,
		);
		expect(cardOf(item)?.system.costs).toEqual([
			{ kind: 'hitDice', amount: 3, source: 'Infuse Strength', roll: '1d10 + 2d6', rolled: 15 },
		]);
	});

	it('asks in the roll window on a fast forward too, and offers the cost there', async () => {
		const actor = hero({ levels: { 8: 6 }, hitDice: { 8: { current: 6 } } });
		const item = infuseStrength(actor);
		dialog.result = { rollMode: 0, resourceAmounts: { 'cost:d8': 1 } };

		await item.activate({ fastForward: true });

		expect(dialog.opened).toHaveLength(1);
		expect(dialog.opened[0].resourceCosts).toEqual([
			expect.objectContaining({ kind: 'hitDice', spend: { mode: 'variable', min: '1', max: '' } }),
		]);
		expect(storedHitDice(actor)[8].current).toBe(5);
	});

	it('keeps the picks to what the hero has, and fills the least count from the largest size', async () => {
		const actor = hero({
			levels: { 10: 1, 6: 2 },
			hitDice: { 10: { current: 1 }, 6: { current: 2 } },
		});
		const item = infuseStrength(actor, { min: '2' });
		dialog.result = { rollMode: 0, resourceAmounts: { 'cost:d10': 4 } };

		await item.activate();

		expect(cardOf(item)?.system.costs).toEqual([
			expect.objectContaining({ amount: 2, roll: '1d10 + 1d6' }),
		]);
	});

	it('spends no more than the most the cost allows', async () => {
		const actor = hero({ levels: { 8: 6 }, hitDice: { 8: { current: 6 } } });
		const item = infuseStrength(actor, { max: '2' });
		dialog.result = { rollMode: 0, resourceAmounts: { 'cost:d8': 5 } };

		await item.activate();

		expect(storedHitDice(actor)[8].current).toBe(4);
	});

	it('refuses the use with a notice when the hero has no Hit Dice, and opens no window', async () => {
		const actor = hero({ levels: { 8: 6 }, hitDice: { 8: { current: 0 } } });
		const item = infuseStrength(actor);

		await item.activate();

		expect(dialog.opened).toHaveLength(0);
		expect(actor.update).not.toHaveBeenCalled();
		expect(notices()).toEqual(['Infuse Strength needs 1 Hit Die. You have 0.']);
	});

	it('gives each size and its temporary dice back when the use stops after the spend', async () => {
		const actor = hero({
			levels: { 10: 3, 6: 2 },
			hitDice: { 10: { current: 3 }, 6: { current: 2, temporary: 1 } },
		});
		const item = infuseStrength(actor);
		dialog.result = { rollMode: 0, resourceAmounts: { 'cost:d10': 1, 'cost:d6': 1 } };
		const failure = new Error('card failed');
		item._createActivationCard.mockRejectedValue(failure);

		await expect(item.activate()).rejects.toBe(failure);

		expect(storedHitDice(actor)).toEqual({
			10: { current: 3, temporary: 0 },
			6: { current: 2, temporary: 1 },
		});
	});

	it('refuses the use when the hero has no Hit Dice left after the window, and posts no card', async () => {
		const actor = hero({ levels: { 8: 6 }, hitDice: { 8: { current: 6 } } });
		const item = infuseStrength(actor);
		dialog.result = { rollMode: 0, resourceAmounts: { 'cost:d8': 2 } };
		dialog.whileOpen = () => {
			storedHitDice(actor)[8] = { current: 0 };
		};

		await item.activate();

		expect(actor.update).not.toHaveBeenCalled();
		expect(item._createActivationCard).not.toHaveBeenCalled();
		expect(notices()).toEqual(['Infuse Strength needs 1 Hit Die. You have 0.']);
	});

	it('refuses the use, and spends nothing, when fewer dice than the least count are left after the window', async () => {
		const actor = hero({ levels: { 8: 6 }, hitDice: { 8: { current: 6 } } });
		const item = infuseStrength(actor, { min: '2' });
		dialog.result = { rollMode: 0, resourceAmounts: { 'cost:d8': 2 } };
		dialog.whileOpen = () => {
			storedHitDice(actor)[8] = { current: 1 };
		};

		await item.activate();

		expect(storedHitDice(actor)[8].current).toBe(1);
		expect(actor.update).not.toHaveBeenCalled();
		expect(item._createActivationCard).not.toHaveBeenCalled();
		expect(notices()).toEqual(['Infuse Strength needs 2 Hit Dice. You have 1.']);
	});

	it('gives back the dice of every Hit Dice cost of the item when the use stops after the spend', async () => {
		const actor = hero({ levels: { 8: 6 }, hitDice: { 8: { current: 6, temporary: 1 } } });
		const item = infuseStrength(actor);
		const second = hitDiceRule(item, { id: 'second', min: '2', max: '2' });
		item.rules.set('second', second);
		dialog.result = { rollMode: 0, resourceAmounts: { 'cost:d8': 1, 'second:d8': 2 } };
		const failure = new Error('card failed');
		item._createActivationCard.mockRejectedValue(failure);

		await expect(item.activate()).rejects.toBe(failure);

		expect(storedHitDice(actor)[8]).toEqual({ current: 6, temporary: 1 });
	});

	it('with Resource Spending off, still rolls the picked dice and takes none', async () => {
		setResourceSpending(false);
		const actor = hero({ levels: { 8: 6 }, hitDice: { 8: { current: 6 } } });
		const item = infuseStrength(actor);
		dialog.result = { rollMode: 0, resourceAmounts: { 'cost:d8': 2 } };

		await item.activate();

		expect(actor.update).not.toHaveBeenCalled();
		expect(healingRollData()?.cost).toMatchObject({ hitDice: 2, hitDiceRoll: 10 });
	});
});

describe('the Field Rest maximum of a Hit Dice cost', () => {
	it('gives the dice their maximum when the cost uses it and the hero has Odd Constitution', async () => {
		const actor = hero({ levels: { 8: 6 }, hitDice: { 8: { current: 6 } }, maximizeHitDice: true });
		const item = infuseStrength(actor, { fieldRestMaximize: true });
		dialog.result = { rollMode: 0, resourceAmounts: { 'cost:d8': 2 } };

		await item.activate();

		expect(healingRollData()?.cost).toMatchObject({ hitDice: 2, hitDiceRoll: 16 });
	});

	it('rolls the dice when the cost does not use it, even with Odd Constitution', async () => {
		const actor = hero({ levels: { 8: 6 }, hitDice: { 8: { current: 6 } }, maximizeHitDice: true });
		const item = infuseStrength(actor);
		dialog.result = { rollMode: 0, resourceAmounts: { 'cost:d8': 2 } };

		await item.activate();

		expect(healingRollData()?.cost).toMatchObject({ hitDiceRoll: 10 });
	});

	it('rolls the dice for a hero with no maximize rule', async () => {
		const actor = hero({ levels: { 8: 6 }, hitDice: { 8: { current: 6 } } });
		const item = infuseStrength(actor, { fieldRestMaximize: true });
		dialog.result = { rollMode: 0, resourceAmounts: { 'cost:d8': 2 } };

		await item.activate();

		expect(healingRollData()?.cost).toMatchObject({ hitDiceRoll: 10 });
	});
});

describe('Infuse Strength from the pack', () => {
	const pack = JSON.parse(
		readFileSync(
			resolve('packs/classFeatures/core/zephyr/zephyr-progression/infuse-strength.json'),
			'utf8',
		),
	);

	function packItem(actor: Hero) {
		const item = infuseStrength(actor);
		item.system = { ...item.system, activation: pack.system.activation };
		const { predicate: _predicate, ...data } = pack.system.rules[0];
		const rule = hitDiceRule(item);
		Object.assign(rule, data, { id: 'cost' });
		item.rules = new Map([['cost', rule]]);
		return item;
	}

	it('spends the picked dice and heals the dice at their Field Rest maximum plus STR for each die', async () => {
		const actor = hero({ levels: { 8: 6 }, hitDice: { 8: { current: 6 } }, maximizeHitDice: true });
		const item = packItem(actor);
		dialog.result = { rollMode: 0, resourceAmounts: { 'cost:d8': 2 } };

		await item.activate();

		expect(storedHitDice(actor)[8].current).toBe(4);
		const formulas = vi.mocked(Roll).mock.calls.map(([formula]) => String(formula));
		expect(formulas.filter((formula) => /\d+d\d+/.test(formula))).toEqual(['2d8']);
		expect(formulas).toContain('@cost.hitDiceRoll + @cost.hitDice * @strength');
		expect(healingRollData()).toMatchObject({ strength: 2, cost: { hitDice: 2, hitDiceRoll: 16 } });
	});
});
