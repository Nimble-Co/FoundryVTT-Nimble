import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChargePoolRuleConfig } from '#utils/chargePool/chargePoolRuleConfig.js';
import { refuseChargeCosts } from '#utils/chargePool/refuseChargeCosts.js';

// chargePoolConsume is deliberately NOT mocked here: this file asserts the real
// validation path, so that a consumer which predicates itself out never refuses
// the use.

/**
 * An item carrying an empty charge pool plus a consumer for it. `consumerApplies`
 * models the consumer's own predicate.
 */
function createItemWithEmptyPool(consumerApplies: boolean): unknown {
	const item = {
		id: 'item-1',
		name: 'Charged Feature',
		flags: {
			[ChargePoolRuleConfig.flagScope]: {
				[ChargePoolRuleConfig.flagKey]: {
					focus: {
						identifier: 'focus',
						current: 0,
						max: 1,
					},
				},
			},
		},
		rules: new Map<string, Record<string, unknown>>([
			[
				'pool',
				{
					type: 'chargePool',
					id: 'pool-rule',
					identifier: 'focus',
					scope: 'item',
					max: '1',
					initial: 'max',
				},
			],
			[
				'consumer',
				{
					type: 'chargeConsumer',
					id: 'consumer-rule',
					poolIdentifier: 'focus',
					poolScope: 'item',
					cost: '1',
					appliesTo: () => consumerApplies,
				},
			],
		]),
		actor: null as unknown,
	};

	item.actor = {
		type: 'character',
		system: { levelUpHistory: [] },
		flags: {},
		items: { contents: [item] },
		getRollData: () => ({}),
	};

	return item;
}

describe('the charge quote of a use with a predicated charge consumer', () => {
	beforeEach(() => {
		(globalThis as unknown as { ui: { notifications: { error: ReturnType<typeof vi.fn> } } }).ui = {
			notifications: { error: vi.fn() },
		};
		(globalThis as unknown as { game: Record<string, unknown> }).game = {
			combat: null,
			settings: { get: vi.fn(() => true) },
			i18n: { localize: (key: string) => key, format: (key: string) => key },
		};
	});

	it('does not refuse the use when the only consumer predicates itself out', () => {
		const item = createItemWithEmptyPool(false) as Item;
		expect(refuseChargeCosts(item, {})).toBe(false);
		expect(ui.notifications?.error).not.toHaveBeenCalled();
	});

	it('still refuses the use when the consumer applies and the pool is empty', () => {
		const item = createItemWithEmptyPool(true) as Item;
		expect(refuseChargeCosts(item, {})).toBe(true);
		expect(ui.notifications?.error).toHaveBeenCalledTimes(1);
	});
});
