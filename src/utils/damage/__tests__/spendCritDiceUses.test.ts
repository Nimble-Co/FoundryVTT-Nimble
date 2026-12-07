import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { giveBack } from '../../cost/costLedger.js';
import { spendCritDiceUses } from '../collectCritDice.js';

function hero() {
	const actor = {
		flags: {} as Record<string, unknown>,
		getFlag: (scope: string, key: string) =>
			(actor.flags[scope] as Record<string, unknown> | undefined)?.[key],
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				if (value instanceof foundry.data.operators.ForcedDeletion) {
					const parts = path.split('.');
					const last = parts.pop() as string;
					delete (foundry.utils.getProperty(actor, parts.join('.')) as Record<string, unknown>)[
						last
					];
				} else foundry.utils.setProperty(actor, path, value);
			}
		}),
	};
	return actor;
}

const roll = (oncePerTurn: boolean) => ({
	critDiceKeys: () => ['savage'],
	options: { critDice: [{ key: 'savage', oncePerTurn }] },
});

describe('the 1/turn uses of crit dice', () => {
	beforeEach(() => {
		vi.stubGlobal('game', {
			...(globalThis as { game?: object }).game,
			combat: { started: true, id: 'c', round: 1, turn: 0, combatant: { id: 'a' } },
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('gives the receipts that give back the uses they spent', async () => {
		const actor = hero();

		const receipts = await spendCritDiceUses(actor as never, roll(true) as never);
		const usesAfterSpend = structuredClone(actor.flags[SYSTEM_ID]);
		for (const receipt of receipts) await giveBack(actor as never, receipt);

		expect(Object.keys((usesAfterSpend as Record<string, object>)?.turnUses ?? {})).toHaveLength(1);
		expect((actor.flags[SYSTEM_ID] as { turnUses?: object })?.turnUses ?? {}).toEqual({});
	});

	it('gives no receipt for crit dice with no 1/turn limit', async () => {
		expect(await spendCritDiceUses(hero() as never, roll(false) as never)).toEqual([]);
	});
});
