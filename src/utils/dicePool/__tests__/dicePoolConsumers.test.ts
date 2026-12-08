import { describe, expect, it, vi } from 'vitest';
import { UNUSABLE_REASON, type UnusableReason } from '../../actorTransformation/unusableReason.js';
import { dicePoolConsumerSelectionCap, getDicePoolConsumers } from '../dicePoolConsumers.js';
import type { CharacterActorLike, DicePoolRuleAny, DicePoolState } from '../types.js';

type MockRule = DicePoolRuleAny & { type: string; label?: string };

type MockItem = {
	id: string;
	name: string;
	img: string | null;
	rules: Map<string, MockRule>;
	system: { description: string };
	unusable?: UnusableReason | null;
};

type MockActor = CharacterActorLike;

function createMockItem(
	id: string,
	name: string,
	rules: MockRule[],
	overrides: { img?: string | null; description?: string } = {},
): MockItem {
	return {
		id,
		name,
		img: overrides.img ?? `icons/${id}.webp`,
		rules: new Map(rules.map((rule, idx) => [rule.id ?? String(idx), rule])),
		system: { description: overrides.description ?? `${name} description` },
	};
}

function createMockActor(items: MockItem[]): MockActor {
	return {
		type: 'character',
		items: {
			contents: items,
			get: (id: string) => items.find((i) => i.id === id),
		},
		getRollData: vi.fn(() => ({})),
	} as unknown as MockActor;
}

function createFuryPool(overrides: Partial<DicePoolState> = {}): DicePoolState {
	return {
		id: 'item-rage:fury',
		identifier: 'fury',
		scope: 'item',
		sourceItemId: 'item-rage',
		sourceItemName: 'Rage',
		label: 'Fury Dice',
		dieSize: 'd4',
		max: 3,
		faces: [2, 3, 4],
		refills: [],
		consumption: 'manual',
		bonusOnAttackDelivery: null,
		...overrides,
	};
}

describe('getDicePoolConsumers', () => {
	it('returns an empty list for a non-character actor', () => {
		const result = getDicePoolConsumers(null, createFuryPool());
		expect(result).toEqual([]);
	});

	it('finds manual diceConsumer rules with an effectFormula targeting the pool', () => {
		const actor = createMockActor([
			createMockItem('tayg', 'That all you got?!', [
				{
					type: 'diceConsumer',
					id: 'tayg-consumer',
					label: 'TAYG',
					poolIdentifier: 'fury',
					poolScope: 'item',
					mode: 'manual',
					cost: '1',
					bonusOnAttackDelivery: null,
					effectFormula: '(@str + @dex) * @n',
				} as MockRule,
			]),
		]);

		const result = getDicePoolConsumers(actor, createFuryPool());
		expect(result).toHaveLength(1);
		expect(result[0]).toMatchObject({
			itemId: 'tayg',
			itemName: 'That all you got?!',
			ruleId: 'tayg-consumer',
			cost: '1',
			effectFormula: '(@str + @dex) * @n',
		});
		expect(result[0].itemImg).toBe('icons/tayg.webp');
		expect(result[0].itemDescription).toBe('That all you got?! description');
	});

	it('defaults effectType to generic and passes an explicit effectType through', () => {
		const consumerRule = (id: string, effectType?: string): MockRule =>
			({
				type: 'diceConsumer',
				id,
				poolIdentifier: 'fury',
				poolScope: 'item',
				mode: 'manual',
				cost: '1',
				bonusOnAttackDelivery: null,
				effectFormula: '@n',
				effectType,
			}) as MockRule;

		const actor = createMockActor([
			createMockItem('plain', 'Plain Spend', [consumerRule('plain-consumer')]),
			createMockItem('tayg', 'That all you got?!', [
				consumerRule('tayg-consumer', 'damageReduction'),
			]),
		]);

		const result = getDicePoolConsumers(actor, createFuryPool());
		expect(result).toHaveLength(2);
		expect(result.find((c) => c.itemId === 'plain')?.effectType).toBe('generic');
		expect(result.find((c) => c.itemId === 'tayg')?.effectType).toBe('damageReduction');
	});

	it('excludes autoBonus consumers (the Rage feature itself)', () => {
		const actor = createMockActor([
			createMockItem('rage', 'Rage', [
				{
					type: 'diceConsumer',
					id: 'rage-autobonus',
					poolIdentifier: 'fury',
					poolScope: 'item',
					mode: 'autoBonus',
					cost: '1',
					bonusOnAttackDelivery: 'melee',
					effectFormula: null,
				} as MockRule,
			]),
		]);

		expect(getDicePoolConsumers(actor, createFuryPool())).toEqual([]);
	});

	it('excludes manual consumers without an effectFormula', () => {
		const actor = createMockActor([
			createMockItem('silent-spender', 'Silent Spender', [
				{
					type: 'diceConsumer',
					id: 'silent-consumer',
					poolIdentifier: 'fury',
					poolScope: 'item',
					mode: 'manual',
					cost: '1',
					bonusOnAttackDelivery: null,
					effectFormula: null,
				} as MockRule,
			]),
		]);

		expect(getDicePoolConsumers(actor, createFuryPool())).toEqual([]);
	});

	it('lists a manual consumer with no effectFormula that gives an effect', () => {
		const actor = createMockActor([
			createMockItem('mandate', 'Shining Mandate', [
				{
					type: 'diceConsumer',
					id: 'mandate-consumer',
					poolIdentifier: 'fury',
					poolScope: 'item',
					mode: 'manual',
					cost: '1',
					bonusOnAttackDelivery: null,
					effectFormula: null,
					effectType: 'giveEffect',
				} as MockRule,
			]),
		]);

		expect(getDicePoolConsumers(actor, createFuryPool())).toEqual([
			expect.objectContaining({
				ruleId: 'mandate-consumer',
				effectFormula: null,
				effectType: 'giveEffect',
			}),
		]);
	});

	it('excludes consumers targeting a different pool identifier', () => {
		const actor = createMockActor([
			createMockItem('judgment-spender', 'Judgment Spender', [
				{
					type: 'diceConsumer',
					id: 'consumer',
					poolIdentifier: 'judgment',
					poolScope: 'actor',
					mode: 'manual',
					cost: '1',
					bonusOnAttackDelivery: null,
					effectFormula: '@n',
				} as MockRule,
			]),
		]);

		expect(getDicePoolConsumers(actor, createFuryPool())).toEqual([]);
	});

	it('excludes consumers whose poolScope does not match the pool', () => {
		const actor = createMockActor([
			createMockItem('wrong-scope', 'Wrong Scope', [
				{
					type: 'diceConsumer',
					id: 'consumer',
					poolIdentifier: 'fury',
					poolScope: 'actor',
					mode: 'manual',
					cost: '1',
					bonusOnAttackDelivery: null,
					effectFormula: '@n',
				} as MockRule,
			]),
		]);

		expect(getDicePoolConsumers(actor, createFuryPool({ scope: 'item' }))).toEqual([]);
	});

	it('excludes disabled consumers', () => {
		const actor = createMockActor([
			createMockItem('disabled', 'Disabled', [
				{
					type: 'diceConsumer',
					id: 'consumer',
					poolIdentifier: 'fury',
					poolScope: 'item',
					mode: 'manual',
					cost: '1',
					disabled: true,
					bonusOnAttackDelivery: null,
					effectFormula: '@n',
				} as MockRule,
			]),
		]);

		expect(getDicePoolConsumers(actor, createFuryPool())).toEqual([]);
	});

	it('sorts results by item name', () => {
		const actor = createMockActor([
			createMockItem('z-item', 'Zeta Strike', [
				{
					type: 'diceConsumer',
					id: 'z-consumer',
					poolIdentifier: 'fury',
					poolScope: 'item',
					mode: 'manual',
					cost: '1',
					bonusOnAttackDelivery: null,
					effectFormula: '@n',
				} as MockRule,
			]),
			createMockItem('a-item', 'Alpha Strike', [
				{
					type: 'diceConsumer',
					id: 'a-consumer',
					poolIdentifier: 'fury',
					poolScope: 'item',
					mode: 'manual',
					cost: '1',
					bonusOnAttackDelivery: null,
					effectFormula: '@n',
				} as MockRule,
			]),
		]);

		const result = getDicePoolConsumers(actor, createFuryPool());
		expect(result.map((c) => c.itemName)).toEqual(['Alpha Strike', 'Zeta Strike']);
	});
});

describe('modifyConsumer integration', () => {
	function taygConsumer(): MockRule {
		return {
			type: 'diceConsumer',
			id: 'tayg-consumer',
			label: 'TAYG',
			poolIdentifier: 'fury',
			poolScope: 'item',
			mode: 'manual',
			cost: '1',
			bonusOnAttackDelivery: null,
			effectFormula: '(@str + @dex) * @n',
			effectType: 'damageReduction',
		} as MockRule;
	}

	function modifier(overrides: Record<string, unknown> = {}): MockRule {
		return {
			type: 'modifyConsumer',
			id: 'boost',
			poolIdentifier: 'fury',
			effectTypeFilter: 'damageReduction',
			appendFormula: '@sum',
			...overrides,
		} as MockRule;
	}

	it('appends the modifier formula to matching consumers', () => {
		const actor = createMockActor([
			createMockItem('tayg', 'That all you got?!', [taygConsumer()]),
			createMockItem('booster', 'Booster Feature', [modifier()]),
		]);

		const result = getDicePoolConsumers(actor, createFuryPool());
		expect(result).toHaveLength(1);
		expect(result[0].effectFormula).toBe('(@str + @dex) * @n + (@sum)');
	});

	it('skips consumers whose effect type does not match the filter', () => {
		const actor = createMockActor([
			createMockItem('generic-spend', 'Generic Spend', [
				{
					type: 'diceConsumer',
					id: 'generic-consumer',
					poolIdentifier: 'fury',
					poolScope: 'item',
					mode: 'manual',
					cost: '1',
					bonusOnAttackDelivery: null,
					effectFormula: '@dexterity * @n',
					effectType: 'generic',
				} as MockRule,
			]),
			createMockItem('booster', 'Booster Feature', [modifier()]),
		]);

		const result = getDicePoolConsumers(actor, createFuryPool());
		expect(result[0].effectFormula).toBe('@dexterity * @n');
	});

	it('does not apply the modifier of an Unusable item, and applies it again with no Form', () => {
		const booster: MockItem = {
			...createMockItem('booster', 'Booster Boon', [modifier()]),
			unusable: UNUSABLE_REASON,
		};
		const actor = createMockActor([
			createMockItem('tayg', 'That all you got?!', [taygConsumer()]),
			booster,
		]);
		expect(getDicePoolConsumers(actor, createFuryPool())[0].effectFormula).toBe(
			'(@str + @dex) * @n',
		);

		booster.unusable = null;
		expect(getDicePoolConsumers(actor, createFuryPool())[0].effectFormula).toBe(
			'(@str + @dex) * @n + (@sum)',
		);
	});

	it('lists no consumer of an Unusable item, except to give back dice that it spent before', () => {
		const tayg: MockItem = {
			...createMockItem('tayg', 'That all you got?!', [taygConsumer()]),
			unusable: UNUSABLE_REASON,
		};
		const actor = createMockActor([tayg]);

		expect(getDicePoolConsumers(actor, createFuryPool())).toEqual([]);
		expect(
			getDicePoolConsumers(actor, createFuryPool(), { includeUnusable: true }).map(
				(each) => each.ruleId,
			),
		).toEqual(['tayg-consumer']);

		tayg.unusable = null;
		expect(getDicePoolConsumers(actor, createFuryPool())).toHaveLength(1);
	});

	it('modifies every consumer on the pool when the filter is blank', () => {
		const actor = createMockActor([
			createMockItem('tayg', 'That all you got?!', [taygConsumer()]),
			createMockItem('booster', 'Booster Feature', [modifier({ effectTypeFilter: '' })]),
		]);

		const result = getDicePoolConsumers(actor, createFuryPool());
		expect(result[0].effectFormula).toBe('(@str + @dex) * @n + (@sum)');
	});

	it('ignores modifiers scoped to a different pool scope', () => {
		// Identifiers are only unique within a scope, so an actor-scoped modifier must not
		// reach an item-scoped pool that happens to share the identifier.
		const actor = createMockActor([
			createMockItem('tayg', 'That all you got?!', [taygConsumer()]),
			createMockItem('booster', 'Booster Feature', [
				modifier({ id: 'actor-scoped-boost', poolScope: 'actor' }),
			]),
		]);

		const result = getDicePoolConsumers(actor, createFuryPool());
		expect(result[0].effectFormula).toBe('(@str + @dex) * @n');
	});

	it('applies an actor-scoped modifier to an actor-scoped pool', () => {
		const actor = createMockActor([
			createMockItem('tayg', 'That all you got?!', [
				{ ...taygConsumer(), poolScope: 'actor' } as MockRule,
			]),
			createMockItem('booster', 'Booster Feature', [
				modifier({ id: 'actor-scoped-boost', poolScope: 'actor' }),
			]),
		]);

		const result = getDicePoolConsumers(
			actor,
			createFuryPool({ id: 'actor:fury', scope: 'actor' }),
		);
		expect(result[0].effectFormula).toBe('(@str + @dex) * @n + (@sum)');
	});

	it('ignores disabled modifiers and modifiers for other pools', () => {
		const actor = createMockActor([
			createMockItem('tayg', 'That all you got?!', [taygConsumer()]),
			createMockItem('booster', 'Booster Feature', [
				modifier({ id: 'disabled-boost', disabled: true }),
				modifier({ id: 'other-pool-boost', poolIdentifier: 'judgment' }),
			]),
		]);

		const result = getDicePoolConsumers(actor, createFuryPool());
		expect(result[0].effectFormula).toBe('(@str + @dex) * @n');
	});

	it('respects the modifier rule predicate via appliesTo', () => {
		const gated = modifier() as MockRule & { appliesTo: () => boolean };
		gated.appliesTo = () => false;

		const actor = createMockActor([
			createMockItem('tayg', 'That all you got?!', [taygConsumer()]),
			createMockItem('booster', 'Booster Feature', [gated]),
		]);

		const result = getDicePoolConsumers(actor, createFuryPool());
		expect(result[0].effectFormula).toBe('(@str + @dex) * @n');
	});

	it('composes multiple modifiers in priority order', () => {
		const actor = createMockActor([
			createMockItem('tayg', 'That all you got?!', [taygConsumer()]),
			createMockItem('booster', 'Booster Feature', [
				modifier({ id: 'second', appendFormula: '@n', priority: 2 }),
				modifier({ id: 'first', appendFormula: '@sum', priority: 1 }),
			]),
		]);

		const result = getDicePoolConsumers(actor, createFuryPool());
		expect(result[0].effectFormula).toBe('(@str + @dex) * @n + (@sum) + (@n)');
	});
});

describe('cardOffer consumers', () => {
	function deathBlowConsumer(overrides: Partial<MockRule> = {}): MockRule {
		return {
			type: 'diceConsumer',
			id: 'death-blow-fury-consumer',
			poolIdentifier: 'fury',
			poolScope: 'item',
			mode: 'manual',
			cost: '1',
			bonusOnAttackDelivery: null,
			effectFormula: '2 * @sum',
			effectType: 'generic',
			cardOffer: 'criticalHit',
			...overrides,
		} as MockRule;
	}

	it('hides them from the sheet panel by default', () => {
		const actor = createMockActor([createMockItem('db', 'Death Blow', [deathBlowConsumer()])]);

		expect(getDicePoolConsumers(actor, createFuryPool())).toHaveLength(0);
	});

	it('returns them when the caller asks for them', () => {
		const actor = createMockActor([createMockItem('db', 'Death Blow', [deathBlowConsumer()])]);

		const result = getDicePoolConsumers(actor, createFuryPool(), { includeCardOffers: true });
		expect(result).toHaveLength(1);
		expect(result[0].ruleId).toBe('death-blow-fury-consumer');
		expect(result[0].itemId).toBe('db');
	});

	it('leaves sheet-panel consumers on the same pool alone', () => {
		const actor = createMockActor([
			createMockItem('db', 'Death Blow', [deathBlowConsumer()]),
			createMockItem('tayg', 'That all you got?!', [
				{
					type: 'diceConsumer',
					id: 'tayg-consumer',
					poolIdentifier: 'fury',
					poolScope: 'item',
					mode: 'manual',
					cost: '1',
					bonusOnAttackDelivery: null,
					effectFormula: '@sum',
				} as MockRule,
			]),
		]);

		const panelOnly = getDicePoolConsumers(actor, createFuryPool());
		expect(panelOnly.map((c) => c.ruleId)).toEqual(['tayg-consumer']);
		expect(getDicePoolConsumers(actor, createFuryPool(), { includeCardOffers: true })).toHaveLength(
			2,
		);
	});
});

describe('selectionOutcome', () => {
	it('defaults to consume and passes an explicit outcome through', () => {
		const actor = createMockActor([
			createMockItem('tayg', 'That all you got?!', [
				{
					type: 'diceConsumer',
					id: 'tayg-consumer',
					poolIdentifier: 'fury',
					poolScope: 'item',
					mode: 'manual',
					cost: '1',
					bonusOnAttackDelivery: null,
					effectFormula: '@n',
				} as MockRule,
			]),
			createMockItem('bf', 'Blood Frenzy', [
				{
					type: 'diceConsumer',
					id: 'bf-consumer',
					poolIdentifier: 'fury',
					poolScope: 'item',
					mode: 'manual',
					cost: '1',
					bonusOnAttackDelivery: null,
					effectFormula: null,
					selectionOutcome: 'maximize',
				} as MockRule,
			]),
		]);

		const result = getDicePoolConsumers(actor, createFuryPool());
		expect(result.find((c) => c.itemId === 'tayg')?.selectionOutcome).toBe('consume');
		expect(result.find((c) => c.itemId === 'bf')?.selectionOutcome).toBe('maximize');
	});

	it('lists formula-less consumers when they transform the picked dice', () => {
		const actor = createMockActor([
			createMockItem('bf', 'Blood Frenzy', [
				{
					type: 'diceConsumer',
					id: 'bf-consumer',
					poolIdentifier: 'fury',
					poolScope: 'item',
					mode: 'manual',
					cost: '1',
					bonusOnAttackDelivery: null,
					effectFormula: null,
					selectionOutcome: 'maximize',
				} as MockRule,
			]),
		]);

		const result = getDicePoolConsumers(actor, createFuryPool());
		expect(result).toHaveLength(1);
		expect(result[0].effectFormula).toBeNull();
	});

	it('drops consumers whose own predicate fails', () => {
		const gated = {
			type: 'diceConsumer',
			id: 'gated-consumer',
			poolIdentifier: 'fury',
			poolScope: 'item',
			mode: 'manual',
			cost: '1',
			bonusOnAttackDelivery: null,
			effectFormula: '@sum',
			appliesTo: () => false,
		} as MockRule;

		const actor = createMockActor([createMockItem('gated', 'Gated Feature', [gated])]);

		expect(getDicePoolConsumers(actor, createFuryPool())).toHaveLength(0);
	});

	it('keeps consumers whose predicate passes', () => {
		const allowed = {
			type: 'diceConsumer',
			id: 'allowed-consumer',
			poolIdentifier: 'fury',
			poolScope: 'item',
			mode: 'manual',
			cost: '1',
			bonusOnAttackDelivery: null,
			effectFormula: '@sum',
			appliesTo: () => true,
		} as MockRule;

		const actor = createMockActor([createMockItem('allowed', 'Allowed Feature', [allowed])]);

		expect(getDicePoolConsumers(actor, createFuryPool())).toHaveLength(1);
	});

	it('still skips formula-less consumers that only spend', () => {
		const actor = createMockActor([
			createMockItem('silent', 'Silent Spender', [
				{
					type: 'diceConsumer',
					id: 'silent-consumer',
					poolIdentifier: 'fury',
					poolScope: 'item',
					mode: 'manual',
					cost: '1',
					bonusOnAttackDelivery: null,
					effectFormula: null,
				} as MockRule,
			]),
		]);

		expect(getDicePoolConsumers(actor, createFuryPool())).toHaveLength(0);
	});
});

describe('dicePoolConsumerSelectionCap', () => {
	const actor = createMockActor([]);

	it('leaves a plain spend uncapped', () => {
		expect(
			dicePoolConsumerSelectionCap(actor, {
				selectionOutcome: 'consume',
				effectType: 'generic',
				cost: '2',
			}),
		).toBeNull();
	});

	it('caps a transforming outcome at its cost', () => {
		expect(
			dicePoolConsumerSelectionCap(actor, {
				selectionOutcome: 'maximize',
				effectType: 'generic',
				cost: '2',
			}),
		).toBe(2);
	});

	it('caps a spend that gives an effect at its cost, and at 1 or more', () => {
		expect(
			dicePoolConsumerSelectionCap(actor, {
				selectionOutcome: 'consume',
				effectType: 'giveEffect',
				cost: '0',
			}),
		).toBe(1);
	});
});
