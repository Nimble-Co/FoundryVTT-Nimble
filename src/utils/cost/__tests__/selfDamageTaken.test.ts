import { beforeEach, describe, expect, it, vi } from 'vitest';

// Setup loads these modules before a hoisted mock could apply.
const fireEvent = vi.fn();
const requestSaves = vi.fn(async () => undefined);
vi.resetModules();
vi.doMock('#utils/lastsUntil/lastsUntilEvents.js', async (importOriginal) => ({
	...(await importOriginal<object>()),
	fireEvent,
}));
vi.doMock('#utils/saveRequest/saveRequests.js', async (importOriginal) => ({
	...(await importOriginal<object>()),
	requestSaves,
}));
const { applyBeyondConsequence } = await import('../resourceCost.js');
const { applyOverdraftConsequence } = await import('../../spell/spellCost.js');

function caster(hpMax = 30) {
	return {
		uuid: 'Actor.tessa',
		system: { attributes: { hp: { value: hpMax, max: hpMax, temp: 0 } } },
		applyDamage: vi.fn(async () => undefined),
	};
}

beforeEach(() => {
	vi.clearAllMocks();
});

describe('damage that a cost deals to the user is damage that the user takes', () => {
	it('once, for a spell cast beyond the mana', async () => {
		const actor = caster();

		await applyOverdraftConsequence(
			actor as never,
			{ type: 'pool', overdraftConsequence: 'halfMaxHpDamage' } as never,
		);

		expect(actor.applyDamage).toHaveBeenCalledWith(15);
		expect(fireEvent.mock.calls).toEqual([['takeDamage', actor, { damageTypes: [] }, null]]);
	});

	it('once, for a use beyond what the user has', async () => {
		const actor = caster();

		await applyBeyondConsequence(
			actor as never,
			{ kind: 'mana', beyond: 'halfMaxHpDamage' } as never,
		);

		expect(actor.applyDamage).toHaveBeenCalledWith(15);
		expect(fireEvent.mock.calls).toEqual([['takeDamage', actor, { damageTypes: [] }, null]]);
	});

	it('not when the consequence deals no damage', async () => {
		const actor = caster(1);

		await applyOverdraftConsequence(
			actor as never,
			{ type: 'pool', overdraftConsequence: 'halfMaxHpDamage' } as never,
		);
		await applyBeyondConsequence(
			actor as never,
			{ kind: 'mana', beyond: 'halfMaxHpDamage' } as never,
		);

		expect(actor.applyDamage).not.toHaveBeenCalled();
		expect(fireEvent).not.toHaveBeenCalled();
	});
});
