import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CardInitiativeHitDice } from '#types/initiativeHitDice.d.ts';
import {
	followInitiativeHitDice,
	giveInitiativeHitDiceOnCard,
	rollInitiativeHitDice,
} from '../initiativeHitDice.js';

let automation = true;

const enduringSoul = {
	type: 'initiativeHitDice',
	initiativeHitDiceSpec: { feature: 'Enduring Soul', dieSize: 8 },
};

function zephyr(current: number, temporary = 0, rules: unknown[] = [enduringSoul]) {
	const actor = {
		rules,
		system: { attributes: { hitDice: { 8: { current, temporary } } as Record<string, any> } },
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				const [, , , size, key] = path.split('.');
				actor.system.attributes.hitDice[size][key] = value;
			}
		}),
	};
	return actor;
}

function card(initiativeHitDice: CardInitiativeHitDice) {
	const message = {
		system: { initiativeHitDice },
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				const key = path.split('.').at(-1) as keyof CardInitiativeHitDice;
				(message.system.initiativeHitDice as unknown as Record<string, unknown>)[key] = value;
			}
		}),
	};
	return message;
}

const hitDiceOf = (actor: ReturnType<typeof zephyr>) => actor.system.attributes.hitDice[8];

describe('Hit Dice at Initiative', () => {
	beforeEach(() => {
		automation = true;
		vi.stubGlobal('game', {
			settings: {
				get: (_scope: string, key: string) => automation || key !== 'automation.applyRuleEffects',
			},
		});
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it('gives temporary Hit Dice equal to the starting actions, above the maximum too', async () => {
		const actor = zephyr(5);

		const given = await rollInitiativeHitDice(actor, 'combat', 2);

		expect(given).toEqual({
			feature: 'Enduring Soul',
			dieSize: 8,
			count: 2,
			given: true,
			combatId: 'combat',
		});
		expect(hitDiceOf(actor)).toEqual({ current: 7, temporary: 2 });
	});

	it('gives nothing with no rule or with no combat', async () => {
		expect(await rollInitiativeHitDice(zephyr(5, 0, []), 'combat', 2)).toBeNull();
		expect(await rollInitiativeHitDice(zephyr(5), null, 2)).toBeNull();
	});

	it('a second roll in the same combat adds to what is left', async () => {
		const actor = zephyr(6, 1);

		await rollInitiativeHitDice(actor, 'combat', 3);

		expect(hitDiceOf(actor)).toEqual({ current: 9, temporary: 4 });
	});

	it('with Feature Effects off, the card button gives them once', async () => {
		automation = false;
		const actor = zephyr(5);

		const onCard = (await rollInitiativeHitDice(actor, 'combat', 2)) as CardInitiativeHitDice;
		expect(onCard.given).toBe(false);
		expect(actor.update).not.toHaveBeenCalled();

		const message = card(onCard);
		await giveInitiativeHitDiceOnCard(message, actor);
		await giveInitiativeHitDiceOnCard(message, actor);

		expect(hitDiceOf(actor)).toEqual({ current: 7, temporary: 2 });
		expect(message.system.initiativeHitDice.given).toBe(true);
	});

	it('a change of the starting actions on the card changes the grant to match', async () => {
		const actor = zephyr(7, 2);
		const message = card({
			feature: 'Enduring Soul',
			dieSize: 8,
			count: 2,
			given: true,
			combatId: 'combat',
		});

		await followInitiativeHitDice(message, actor, 3);
		expect(hitDiceOf(actor)).toEqual({ current: 8, temporary: 3 });
		expect(message.system.initiativeHitDice.count).toBe(3);

		await followInitiativeHitDice(message, actor, 1);
		expect(hitDiceOf(actor)).toEqual({ current: 6, temporary: 1 });
	});

	it('a smaller grant never takes permanent Hit Dice', async () => {
		const actor = zephyr(5, 0);
		const message = card({
			feature: 'Enduring Soul',
			dieSize: 8,
			count: 2,
			given: true,
			combatId: 'combat',
		});

		await followInitiativeHitDice(message, actor, 1);

		expect(hitDiceOf(actor)).toEqual({ current: 5, temporary: 0 });
	});

	it('before the button, a change updates only the number on the card', async () => {
		const actor = zephyr(5);
		const message = card({
			feature: 'Enduring Soul',
			dieSize: 8,
			count: 2,
			given: false,
			combatId: 'combat',
		});

		await followInitiativeHitDice(message, actor, 3);

		expect(actor.update).not.toHaveBeenCalled();
		expect(message.system.initiativeHitDice.count).toBe(3);
	});
});
