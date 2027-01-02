import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SummonDefinition } from '../summonRules.js';

const {
	summonCreature,
	endSummon,
	validateItemChargeConsumption,
	consumeOnResolvedItemUse,
	notifyChargeFailure,
} = vi.hoisted(() => ({
	summonCreature: vi.fn(),
	endSummon: vi.fn(),
	validateItemChargeConsumption: vi.fn(),
	consumeOnResolvedItemUse: vi.fn(),
	notifyChargeFailure: vi.fn(),
}));

vi.mock('../summonCreature.js', () => ({
	default: (...args: unknown[]) => summonCreature(...args),
	endSummon: (...args: unknown[]) => endSummon(...args),
}));

vi.mock('../../chargePool/chargePoolConsume.js', () => ({
	validateItemChargeConsumption: (...args: unknown[]) => validateItemChargeConsumption(...args),
	consumeOnResolvedItemUse: (...args: unknown[]) => consumeOnResolvedItemUse(...args),
}));

vi.mock('../../chargePool/notifyChargeFailure.js', () => ({
	notifyChargeFailure: (...args: unknown[]) => notifyChargeFailure(...args),
}));

const definition = (presence: SummonDefinition['rules']['presence']): SummonDefinition => ({
	identifier: 'gran-gran',
	source: 'Gran Gran',
	sourceId: 'gran-gran',
	sourceImg: '',
	creatureUuid: '',
	resolvedMax: null,
	rules: {
		presence,
		broughtIn: presence === 'abstracted' ? 'permanent' : 'rest',
		statedEnd: '',
		controlInCombat: null,
		controlOutOfCombat: null,
		turnTiming: null,
		commandCost: null,
		commandsPerTurn: null,
		actionsPerTurn: null,
		disposition: null,
		onSceneChange: null,
		whenUncommanded: null,
		maxActive: '',
		atCap: 'ask',
		endConditions: [],
	},
});

function actor(presence: SummonDefinition['rules']['presence'] = 'none') {
	return {
		system: { summons: [definition(presence)] },
		items: { get: () => ({ uuid: 'Item.gran-gran', name: 'Gran Gran' }) },
	};
}

describe('beginSummon', () => {
	beforeEach(() => {
		summonCreature.mockReset();
		endSummon.mockReset();
		validateItemChargeConsumption.mockReset();
		consumeOnResolvedItemUse.mockReset();
		notifyChargeFailure.mockReset();
		validateItemChargeConsumption.mockReturnValue({ ok: true });
		consumeOnResolvedItemUse.mockResolvedValue({ ok: true });
		summonCreature.mockResolvedValue({ id: 'cast-1' });
	});

	it('spends the use after the cast is recorded', async () => {
		const { default: beginSummon } = await import('../beginSummon.js');

		await beginSummon(actor() as never, 'gran-gran');

		expect(summonCreature).toHaveBeenCalledWith(
			expect.objectContaining({ sourceName: 'Gran Gran', count: 1 }),
		);
		expect(consumeOnResolvedItemUse).toHaveBeenCalled();
		expect(endSummon).not.toHaveBeenCalled();
	});

	it('starts a friend with the configured uses even without a spell card', async () => {
		const { default: beginSummon } = await import('../beginSummon.js');
		const hero = actor();
		hero.system.summons[0].rules.usePools = [
			{ identifier: 'help', max: '@will', dismissWhenEmpty: false },
		];
		await beginSummon({ ...hero, getRollData: () => ({ will: 4 }) }, 'gran-gran');
		expect(summonCreature.mock.calls[0][0].usePools).toEqual([
			{ identifier: 'help', remaining: 4, max: 4, unit: 'use', dismissWhenEmpty: false },
		]);
	});

	it('allows a confirmed repeat without refilling or spending another use', async () => {
		const { default: beginSummon } = await import('../beginSummon.js');
		validateItemChargeConsumption.mockReturnValue({
			ok: false,
			failure: { code: 'insufficientCharges' },
		});
		await beginSummon(actor(), 'gran-gran');
		expect(summonCreature).not.toHaveBeenCalled();
		await beginSummon(actor(), 'gran-gran', { repeat: true });
		expect(summonCreature).toHaveBeenCalledOnce();
		expect(consumeOnResolvedItemUse).not.toHaveBeenCalled();
		validateItemChargeConsumption.mockReturnValue({ ok: false, failure: { code: 'poolMissing' } });
		await beginSummon(actor(), 'gran-gran', { repeat: true });
		expect(summonCreature).toHaveBeenCalledOnce();
	});

	it('leaves the charge when the cast does not happen', async () => {
		summonCreature.mockResolvedValue(null);
		const { default: beginSummon } = await import('../beginSummon.js');

		await beginSummon(actor() as never, 'gran-gran');

		expect(consumeOnResolvedItemUse).not.toHaveBeenCalled();
	});

	it('ends the cast when the spend fails', async () => {
		consumeOnResolvedItemUse.mockResolvedValue({
			ok: false,
			failure: {
				code: 'usedThisTurn',
				poolIdentifier: '',
				poolLabel: '',
				required: 0,
				available: 0,
			},
		});
		const { default: beginSummon } = await import('../beginSummon.js');

		await beginSummon(actor() as never, 'gran-gran');

		expect(endSummon).toHaveBeenCalledWith(expect.anything(), 'cast-1');
		expect(notifyChargeFailure).toHaveBeenCalled();
	});

	it('does not cast a beast that stays with the hero', async () => {
		const { default: beginSummon } = await import('../beginSummon.js');

		await beginSummon(actor('abstracted') as never, 'gran-gran');

		expect(summonCreature).not.toHaveBeenCalled();
		expect(consumeOnResolvedItemUse).not.toHaveBeenCalled();
	});
});
