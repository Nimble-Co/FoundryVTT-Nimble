import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { heroActorStub } from '../../../../tests/fixtures/itemActivation.js';
import { readItem } from '../../../../tests/fixtures/packContent.js';
import { testDependencies } from '../../../managers/ItemActivationManager.js';
import { ResourceCostRule } from '../../../models/rules/resourceCost.js';
import { extractDamageEffectsFromItem } from '../../../view/dialogs/itemActivationConfigDialogHelpers.js';
import { NimbleBaseActor } from '../../actor/base.svelte.js';
import { NimbleChatMessage } from '../../chatMessage.js';
import { NimbleFeatureItem } from '../feature.js';
import { NimbleObjectItem } from '../object.js';

type Globals = Record<string, any>;
const globals = globalThis as Globals;

if (typeof Math.clamp !== 'function') {
	Math.clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
}

const pack = readItem(
	'packs/classFeatures/core/commander/commanders-order/i-can-do-this-all-day.json',
);
const risingPhoenixPack = readItem(
	'packs/classFeatures/core/commander/commander-subclasses/spellblade/rising-phoenix.json',
);

/** The identifier of the use pool of a pack item. */
function poolOf(source: typeof pack): string {
	return (source.system.rules as Array<{ type: string; identifier: string }>).find(
		({ type }) => type === 'chargePool',
	)?.identifier as string;
}

function hero({ hitDice = 6, strength = 3 } = {}) {
	const actor = heroActorStub({ rollData: () => ({ strength }) });
	Object.assign(actor.system.attributes, {
		hitDice: { 8: { current: hitDice } },
		bonusHitDice: [],
		hitDiceSizeBonus: 0,
	});
	Object.assign(actor, {
		classes: { commander: { system: { hitDieSize: 8, classLevel: 6 } } },
	});
	return actor;
}

type Hero = ReturnType<typeof hero>;

function d8Left(actor: Hero): number {
	return (actor.system.attributes as unknown as { hitDice: Record<number, { current: number }> })
		.hitDice[8].current;
}

/** I Can Do This ALL DAY! (or another pack item) from the pack, with `charges` uses left. */
function allDay(actor: Hero, charges = 1, source = pack) {
	const POOL = poolOf(source);
	const item = Object.assign(Object.create(NimbleFeatureItem.prototype), {
		id: 'all-day',
		uuid: 'Actor.hero.Item.all-day',
		name: source.name,
		img: 'icon.webp',
		permission: 3,
		tags: new Set<string>(),
		actor,
		isEmbedded: true,
		type: 'feature',
		flags: { nimble: { chargePools: { [POOL]: { identifier: POOL, current: charges, max: 1 } } } },
		system: structuredClone(source.system),
		effects: new Map(
			(source.effects as Array<{ _id: string }>).map((effect) => [effect._id, effect]),
		),
		getDomain: () => new Set<string>(),
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				foundry.utils.setProperty(item, path, value);
			}
		}),
		_createActivationCard: vi.fn(async () => null),
		prepareChatCardData: vi.fn(async () => ({})),
	});
	const rules = (source.system.rules as Array<Record<string, unknown>>).map((data) => {
		if (data.type !== 'resourceCost') return [data.id, { ...data, appliesTo: () => true }];
		const rule = new ResourceCostRule({ type: 'resourceCost' } as never, { strict: false });
		const { predicate: _predicate, ...fields } = data;
		Object.assign(rule, fields);
		Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
		Object.defineProperty(rule, 'predicate', {
			get: () => ({ size: 0, test: () => true }),
			configurable: true,
		});
		return [data.id, rule];
	});
	item.rules = new Map(rules as Array<[string, unknown]>);
	actor.items.contents.push(item);
	return item;
}

function chargesLeft(item: ReturnType<typeof allDay>): number {
	return Object.values(item.flags.nimble.chargePools as Record<string, { current: number }>)[0]
		.current;
}

type CardData = { system: { activation: { effects: Array<Record<string, any>> } } };

function cardDataOf(item: ReturnType<typeof allDay>): CardData {
	return item._createActivationCard.mock.calls[0]?.[0] as CardData;
}

function setHpStepOf(item: ReturnType<typeof allDay>) {
	return cardDataOf(item).system.activation.effects.find((node) => node.type === 'healing');
}

/**
 * Each die lands on `face`, or on its size when maximized. A formula with no die is a number once
 * `@cost.hitDiceRoll` is read.
 */
function diceLandOn(face: number) {
	vi.mocked(Roll).mockImplementation(((formula: string, data?: Record<string, any>) => {
		const dice = [...formula.matchAll(/(\d+)d(\d+)/g)];
		const totalOf = (maximize = false) =>
			dice.length
				? dice.reduce(
						(sum, [, count, size]) => sum + Number(count) * (maximize ? Number(size) : face),
						0,
					)
				: Number(formula.replace('@cost.hitDiceRoll', String(data?.cost?.hitDiceRoll)));
		const roll = {
			formula,
			data,
			total: totalOf(),
			dice: [],
			evaluate: async ({ maximize = false } = {}) => {
				roll.total = totalOf(maximize);
				return roll;
			},
			evaluateSync: () => roll,
			toJSON: () => ({ formula, total: roll.total }),
		};
		return roll;
	}) as never);
}

/** A damage roll: the Roll stub, with the options a DamageRoll keeps. */
function FakeDamageRoll(formula: string, data: Record<string, unknown>, options: object) {
	return Object.assign(new Roll(formula, data), { options, isCritical: false, isMiss: false });
}

/** A commander with this HP, as the card of the use finds them. */
function cardActor(hp: { value: number; max: number }) {
	const actor = new NimbleBaseActor({
		_id: 'hero',
		name: 'Hero',
		type: 'character',
		system: { attributes: { hp: { temp: 0, ...hp } } },
	} as never);
	actor.rules = [];
	return Object.assign(actor, {
		uuid: 'Actor.hero',
		effects: [],
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				foundry.utils.setProperty(actor, path, value);
			}
		}),
	});
}

/** The card of the use, as posted, with its self steps applied. */
async function postCard(
	data: CardData,
	actor: ReturnType<typeof cardActor>,
	targets: string[] = [],
) {
	const message = new NimbleChatMessage({
		type: 'feature',
		speaker: { actor: 'hero' },
		system: { targets, isCritical: false, isMiss: false, activation: { effects: [] } },
	} as unknown as ChatMessage.CreateData);
	message.update = vi.fn(async (changes: Record<string, unknown>) => {
		for (const [path, value] of Object.entries(changes)) {
			foundry.utils.setProperty(message, path, value);
		}
	}) as never;
	Object.defineProperty(message, 'effectNodes', {
		get: () => [data.system.activation.effects],
	});
	globals.fromUuidSync = vi.fn((uuid: string) => (uuid === actor.uuid ? actor : null));
	vi.spyOn(
		NimbleChatMessage as unknown as { getSpeakerActor(): unknown },
		'getSpeakerActor',
	).mockReturnValue(actor);
	await message.applySelfHealing();
	return message as unknown as { system: { appliedHealing: Record<string, any> } };
}

const dialog = {
	result: { rollMode: 0 } as Record<string, unknown> | null,
	opened: [] as Array<Record<string, unknown>>,
	/** What changes on the hero while the window is open. */
	whileOpen: null as (() => void) | null,
};

/** The answer with the first damage formula, as the real window sends it. */
function FakeActivationDialog(_actor: unknown, item: Item, _title: string, data: object) {
	dialog.opened.push(data as Record<string, unknown>);
	dialog.whileOpen?.();
	const rollFormula = extractDamageEffectsFromItem(item)[0]?.formula || '0';
	const answer = dialog.result && { ...dialog.result, rollFormula };
	return { render: async () => undefined, promise: Promise.resolve(answer) };
}

function notices(): string[] {
	return [
		...vi.mocked(ui.notifications!.error).mock.calls,
		...vi.mocked(ui.notifications!.warn).mock.calls,
	].map(([message]) => String(message));
}

let saved: Record<string, unknown>;

beforeEach(() => {
	saved = {
		settings: globals.game.settings,
		combat: globals.game.combat,
		ItemActivationConfigDialog: testDependencies.ItemActivationConfigDialog,
		DamageRoll: testDependencies.DamageRoll,
	};
	dialog.result = { rollMode: 0 };
	dialog.opened = [];
	dialog.whileOpen = null;
	testDependencies.ItemActivationConfigDialog = FakeActivationDialog as never;
	testDependencies.DamageRoll = FakeDamageRoll as never;
	globals.game.settings = { get: (_scope: string, key: string) => key !== 'debug' };
	globals.game.combat = null;
	(Hooks.call as ReturnType<typeof vi.fn>).mockReturnValue(true);
	globals.ChatMessage.getSpeaker = vi.fn(() => ({}));
	globals.CONST.CHAT_MESSAGE_STYLES = { OTHER: 0 };
	globals.CONFIG.sounds = { dice: 'dice' };
	vi.mocked(ui.notifications!.error).mockClear();
	vi.mocked(ui.notifications!.warn).mockClear();
	diceLandOn(4);
});

afterEach(() => {
	globals.game.settings = saved.settings;
	globals.game.combat = saved.combat;
	testDependencies.ItemActivationConfigDialog = saved.ItemActivationConfigDialog as never;
	testDependencies.DamageRoll = saved.DamageRoll as never;
	vi.mocked(Roll).mockReset();
	vi.restoreAllMocks();
});

describe('I Can Do This ALL DAY! from the sheet', () => {
	it('spends the picked Hit Dice and its 1/encounter charge', async () => {
		const actor = hero();
		const item = allDay(actor);
		dialog.result = { rollMode: 0, resourceAmounts: { [costKey(item, 8)]: 2 } };

		await item.activate();

		expect(dialog.opened[0].resourceCosts).toEqual([expect.objectContaining({ kind: 'hitDice' })]);
		expect(d8Left(actor)).toBe(4);
		expect(chargesLeft(item)).toBe(0);
	});

	it('sets the HP to the sum rolled, with no STR, as a heal line on the card', async () => {
		const actor = hero({ strength: 3 });
		const item = allDay(actor);
		dialog.result = { rollMode: 0, resourceAmounts: { [costKey(item, 8)]: 2 } };

		await item.activate();
		const user = cardActor({ value: 3, max: 20 });
		const card = await postCard(cardDataOf(item), user);

		expect(setHpStepOf(item)).toMatchObject({ healingType: 'setHp', recipient: 'self' });
		expect(user.system.attributes.hp.value).toBe(8);
		const record = Object.values(card.system.appliedHealing)[0];
		expect(record).toMatchObject({ healingType: 'setHp' });
		expect(record.targets).toEqual([
			expect.objectContaining({ uuid: 'Actor.hero', previousHp: 3, newHp: 8 }),
		]);
	});

	it('stops at max HP', async () => {
		const actor = hero();
		const item = allDay(actor);
		dialog.result = { rollMode: 0, resourceAmounts: { [costKey(item, 8)]: 4 } };

		await item.activate();
		const user = cardActor({ value: 2, max: 12 });
		await postCard(cardDataOf(item), user);

		expect(user.system.attributes.hp.value).toBe(12);
	});

	it('lowers the HP when the sum rolled is below it', async () => {
		const actor = hero();
		const item = allDay(actor);
		dialog.result = { rollMode: 0, resourceAmounts: { [costKey(item, 8)]: 1 } };

		await item.activate();
		const user = cardActor({ value: 15, max: 20 });
		await postCard(cardDataOf(item), user);

		expect(user.system.attributes.hp.value).toBe(4);
	});

	it('goes to the user, not to the targets of the card', async () => {
		const actor = hero();
		const item = allDay(actor);
		dialog.result = { rollMode: 0, resourceAmounts: { [costKey(item, 8)]: 2 } };

		await item.activate();
		const data = cardDataOf(item);
		for (const node of data.system.activation.effects) delete node.recipient;
		const user = cardActor({ value: 3, max: 20 });
		const card = await postCard(data, user, ['Scene.s.Token.enemy']);

		expect(user.system.attributes.hp.value).toBe(8);
		expect(Object.values(card.system.appliedHealing)[0].targets).toEqual([
			expect.objectContaining({ uuid: 'Actor.hero' }),
		]);
	});

	it('is refused as other spent uses are when the charge is spent, and spends no Hit Dice', async () => {
		const actor = hero();
		const item = allDay(actor, 0);
		dialog.result = { rollMode: 0, resourceAmounts: { [costKey(item, 8)]: 2 } };

		await item.activate();

		expect(item._createActivationCard).not.toHaveBeenCalled();
		expect(d8Left(actor)).toBe(6);
		expect(notices()).toEqual([
			'I Can Do This ALL DAY! needs 1 charge(s) from "I Can Do This ALL DAY! use", but only 0 are available.',
		]);
	});

	it('keeps its charge when the hero has no Hit Dice left after the window', async () => {
		const actor = hero();
		const item = allDay(actor);
		dialog.result = { rollMode: 0, resourceAmounts: { [costKey(item, 8)]: 2 } };
		dialog.whileOpen = () => {
			(
				actor.system.attributes as unknown as { hitDice: Record<number, { current: number }> }
			).hitDice[8] = { current: 0 };
		};

		await item.activate();

		expect(item._createActivationCard).not.toHaveBeenCalled();
		expect(chargesLeft(item)).toBe(1);
		expect(notices()).toEqual(['I Can Do This ALL DAY! needs 1 Hit Die. You have 0.']);
	});

	it('has no note step left', () => {
		expect(
			(pack.system.activation.effects as Array<{ type: string }>).map(({ type }) => type),
		).toEqual(['healing']);
	});
});

/** The roll window key of the Hit Dice cost of `item` for one die size. */
function costKey(item: ReturnType<typeof allDay>, size: number): string {
	const [id] = [...item.rules.entries()].find(([, rule]) => rule instanceof ResourceCostRule) ?? [];
	return `${id}:d${size}`;
}

const SET_HP = {
	id: 'set-hp',
	type: 'healing',
	healingType: 'setHp',
	formula: '2d6',
	recipient: 'self',
	parentContext: null,
	parentNode: null,
};

/** An item with one Set HP step of 2d6. */
function setHpItem(actor: Hero, { consumable = false } = {}) {
	const prototype = consumable ? NimbleObjectItem.prototype : NimbleFeatureItem.prototype;
	const item = Object.assign(Object.create(prototype), {
		id: 'set-hp-item',
		uuid: 'Actor.hero.Item.set-hp-item',
		name: 'Second Chance',
		img: 'icon.webp',
		permission: 3,
		tags: new Set<string>(),
		actor,
		isEmbedded: true,
		type: consumable ? 'object' : 'feature',
		flags: {},
		rules: new Map(),
		system: {
			...(consumable ? { objectType: 'consumable', properties: { selected: [] } } : {}),
			activation: { effects: [structuredClone(SET_HP)], targets: { count: 1 } },
			description: '',
		},
		getDomain: () => new Set<string>(),
		_createActivationCard: vi.fn(async () => null),
		prepareChatCardData: vi.fn(async () => ({})),
	});
	return item;
}

function setHpStepOn(item: ReturnType<typeof setHpItem>) {
	return (item._createActivationCard.mock.calls[0]?.[0] as CardData).system.activation.effects[0];
}

describe('a Set HP step', () => {
	it('gets no healing potion bonus on a consumable', async () => {
		const actor = hero();
		Object.assign(actor.system, { healingPotionBonus: 2 });
		const item = setHpItem(actor, { consumable: true });

		await item.activate();

		const formulas = vi.mocked(Roll).mock.calls.map(([formula]) => String(formula));
		expect(formulas).toContain('2d6');
		expect(formulas).not.toContain('4d6');
		expect(setHpStepOn(item)).toMatchObject({ healingType: 'setHp', roll: { total: 8 } });
	});

	it('stays a Set HP step under a max healing rule that gives temp HP, and rolls the max', async () => {
		const actor = hero();
		const item = setHpItem(actor);
		const rule = {
			type: 'maxDamage',
			id: 'max',
			label: 'Lifeblood',
			use: 'healing',
			tempHpChoice: true,
			canPay: true,
			covers: () => true,
			parentDocument: { uuid: 'Actor.hero.Item.lifeblood' },
		};
		actor.rules = [rule];
		dialog.result = {
			rollMode: 0,
			maxDamage: { key: 'Actor.hero.Item.lifeblood:max', tempHp: true },
		};

		await item.activate();

		expect(setHpStepOn(item)).toMatchObject({ healingType: 'setHp', roll: { total: 12 } });
	});

	it('gives the card no target when the user has a token and no target is chosen', async () => {
		const actor = hero();
		actor.getActiveTokens = () => [{ document: { uuid: 'Scene.s.Token.hero' } }] as never;
		const item = setHpItem(actor);

		await item.activate();

		expect(
			(item._createActivationCard.mock.calls[0]?.[0] as { system: { targets: string[] } }).system
				.targets,
		).toEqual([]);
	});

	it('still gives a healing step for the targets the token of the user when no target is chosen', async () => {
		const actor = hero();
		actor.getActiveTokens = () => [{ document: { uuid: 'Scene.s.Token.hero' } }] as never;
		const item = setHpItem(actor);
		item.system.activation.effects = [{ ...SET_HP, healingType: 'healing', recipient: undefined }];

		await item.activate();

		expect(
			(item._createActivationCard.mock.calls[0]?.[0] as { system: { targets: string[] } }).system
				.targets,
		).toEqual(['Scene.s.Token.hero']);
	});
});

describe('a Set HP step with a value of 0', () => {
	function zeroItem(actor: Hero, step: Record<string, unknown> = {}) {
		const item = setHpItem(actor);
		item.system.activation.effects = [{ ...SET_HP, formula: '0', ...step }];
		return item;
	}

	const cardData = (item: ReturnType<typeof setHpItem>) =>
		item._createActivationCard.mock.calls[0]?.[0] as CardData;

	it('sets the HP to 0 on use', async () => {
		const item = zeroItem(hero());

		await item.activate();
		const user = cardActor({ value: 9, max: 20 });
		const card = await postCard(cardData(item), user);

		expect(user.system.attributes.hp.value).toBe(0);
		expect(card.system.appliedHealing['set-hp'].targets).toEqual([
			expect.objectContaining({ previousHp: 9, newHp: 0 }),
		]);
	});

	it('sets the HP to 0 at the Apply Healing click', async () => {
		const item = zeroItem(hero(), { waitsForClick: true });

		await item.activate();
		const user = cardActor({ value: 9, max: 20 });
		const card = (await postCard(cardData(item), user)) as unknown as NimbleChatMessage;
		expect(user.system.attributes.hp.value).toBe(9);

		await card.applyHealing(0, 'setHp', 'set-hp', 'self');

		expect(user.system.attributes.hp.value).toBe(0);
	});

	it('leaves a heal of 0 doing nothing', async () => {
		const item = zeroItem(hero(), { healingType: 'healing' });

		await item.activate();
		const user = cardActor({ value: 9, max: 20 });
		const card = await postCard(cardData(item), user);

		expect(user.system.attributes.hp.value).toBe(9);
		expect(card.system.appliedHealing ?? {}).toEqual({});
	});
});

describe('Rising Phoenix from the sheet', () => {
	function damageStepOf(item: ReturnType<typeof allDay>) {
		return cardDataOf(item).system.activation.effects.find((node) => node.type === 'damage');
	}

	it('sets the HP to the sum rolled and spends the Hit Dice and its 1/encounter charge', async () => {
		const actor = hero();
		const item = allDay(actor, 1, risingPhoenixPack);
		dialog.result = { rollMode: 0, resourceAmounts: { [costKey(item, 8)]: 2 } };

		await item.activate();
		const user = cardActor({ value: 3, max: 20 });
		await postCard(cardDataOf(item), user);

		expect(d8Left(actor)).toBe(4);
		expect(chargesLeft(item)).toBe(0);
		expect(user.system.attributes.hp.value).toBe(8);
	});

	it('deals the full sum as fire damage to the targets, also when the HP stops at max HP', async () => {
		const actor = hero();
		const item = allDay(actor, 1, risingPhoenixPack);
		dialog.result = { rollMode: 0, resourceAmounts: { [costKey(item, 8)]: 3 } };

		await item.activate();
		const user = cardActor({ value: 2, max: 5 });
		await postCard(cardDataOf(item), user);

		expect(user.system.attributes.hp.value).toBe(5);
		expect(damageStepOf(item)).toMatchObject({
			damageType: 'fire',
			canCrit: false,
			canMiss: false,
			roll: { total: 12 },
		});
	});

	it('gives the targets Smoldering', async () => {
		const actor = hero();
		const item = allDay(actor, 1, risingPhoenixPack);
		dialog.result = { rollMode: 0, resourceAmounts: { [costKey(item, 8)]: 1 } };

		await item.activate();

		const step = cardDataOf(item).system.activation.effects.find(
			(node) => node.type === 'applyEffect',
		);
		expect(step).toMatchObject({ recipient: 'targets' });
		const effect = (risingPhoenixPack.effects as Array<{ _id: string; statuses: string[] }>).find(
			({ _id }) => _id === step?.effectId,
		);
		expect(effect?.statuses).toEqual(['smoldering']);
	});
});
