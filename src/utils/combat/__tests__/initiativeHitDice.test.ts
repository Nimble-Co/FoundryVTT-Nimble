import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import type { CardInitiativeHitDice } from '#types/initiativeHitDice.d.ts';
import {
	followInitiativeHitDice,
	giveInitiativeHitDiceOnCard,
	initiativeHitDiceHolders,
	rollInitiativeHitDice,
} from '../initiativeHitDice.js';

let automation = true;
let combatIds = new Set<string>();

const enduringSoul = {
	type: 'initiativeHitDice',
	initiativeHitDiceSpec: { feature: 'Enduring Soul', dieSize: 8 },
};

function zephyr(current: number, temporary = 0, rules: unknown[] = [enduringSoul]) {
	const flags: Record<string, unknown> = {};
	const actor = {
		rules,
		system: { attributes: { hitDice: { 8: { current, temporary } } as Record<string, any> } },
		getFlag: (_scope: string, key: string) => flags[key],
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				const parts = path.split('.');
				if (parts[0] === 'flags') flags[parts.at(-1) as string] = value;
				else actor.system.attributes.hitDice[parts[3]][parts[4]] = value;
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
		combatIds = new Set(['combat', 'next combat']);
		vi.stubGlobal('game', {
			settings: {
				get: (_scope: string, key: string) => automation || key !== 'automation.applyRuleEffects',
			},
			combats: { get: (id: string) => (combatIds.has(id) ? { id } : undefined) },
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
			granted: 2,
			combatId: 'combat',
		});
		expect(hitDiceOf(actor)).toEqual({ current: 7, temporary: 2 });
	});

	it('gives nothing with no rule or with no combat', async () => {
		expect(await rollInitiativeHitDice(zephyr(5, 0, []), 'combat', 2)).toBeNull();
		expect(await rollInitiativeHitDice(zephyr(5), null, 2)).toBeNull();
	});

	it('gives nothing again in the same combat, and again in the next combat', async () => {
		const actor = zephyr(5);

		await rollInitiativeHitDice(actor, 'combat', 2);
		expect(await rollInitiativeHitDice(actor, 'combat', 3)).toBeNull();
		expect(hitDiceOf(actor)).toEqual({ current: 7, temporary: 2 });

		await rollInitiativeHitDice(actor, 'next combat', 1);
		expect(hitDiceOf(actor)).toEqual({ current: 8, temporary: 3 });
	});

	it('with Feature Effects off, a second roll in the same combat shows no second button', async () => {
		automation = false;
		const actor = zephyr(5);

		await rollInitiativeHitDice(actor, 'combat', 2);

		expect(await rollInitiativeHitDice(actor, 'combat', 2)).toBeNull();
	});

	it('with Feature Effects off, the card button gives them once', async () => {
		automation = false;
		const actor = zephyr(5);

		const onCard = (await rollInitiativeHitDice(actor, 'combat', 2)) as CardInitiativeHitDice;
		expect(onCard.given).toBe(false);
		expect(hitDiceOf(actor)).toEqual({ current: 5, temporary: 0 });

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
			granted: 2,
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
			granted: 2,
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
			granted: 0,
			combatId: 'combat',
		});

		await followInitiativeHitDice(message, actor, 3);

		expect(actor.update).not.toHaveBeenCalled();
		expect(message.system.initiativeHitDice.count).toBe(3);
	});

	it('a change down and back up never gives more dice than the card says', async () => {
		const actor = zephyr(1, 0);
		const message = card({
			feature: 'Enduring Soul',
			dieSize: 8,
			count: 2,
			given: true,
			granted: 2,
			combatId: 'combat',
		});

		await followInitiativeHitDice(message, actor, 1);
		await followInitiativeHitDice(message, actor, 2);

		expect(hitDiceOf(actor)).toEqual({ current: 1, temporary: 0 });
		expect(message.system.initiativeHitDice.count).toBe(2);
	});

	it('the card button gives nothing after its combat ends', async () => {
		const actor = zephyr(5);
		const message = card({
			feature: 'Enduring Soul',
			dieSize: 8,
			count: 2,
			given: false,
			granted: 0,
			combatId: 'combat',
		});
		combatIds.delete('combat');

		await giveInitiativeHitDiceOnCard(message, actor);

		expect(hitDiceOf(actor)).toEqual({ current: 5, temporary: 0 });
		expect(actor.update).not.toHaveBeenCalled();
	});
});

describe('Heroes whose Initiative Hit Dice end with a combat', () => {
	const flagged = (combatId: string | undefined) => ({
		getFlag: (_scope: string, key: string) =>
			key === 'initiativeHitDiceCombat' ? combatId : undefined,
	});
	const unlinkedToken = (combatId: string | undefined) => ({
		actorLink: false,
		_source: { delta: { flags: { [SYSTEM_ID]: { initiativeHitDiceCombat: combatId } } } },
		actor: flagged(combatId),
	});

	it('finds the world heroes and unlinked tokens that this combat gave dice, and no others', () => {
		const inThisCombat = flagged('combat');
		const inOtherCombat = flagged('next combat');
		const tokenHere = unlinkedToken('combat');
		const tokenElsewhere = unlinkedToken('next combat');
		vi.stubGlobal('game', {
			actors: { contents: [inThisCombat, inOtherCombat, flagged(undefined)] },
			scenes: {
				contents: [
					{ tokens: { contents: [tokenHere, tokenElsewhere] } },
					{ tokens: { contents: [{ actorLink: true, _source: {}, actor: inThisCombat }] } },
				],
			},
		});

		expect(initiativeHitDiceHolders('combat')).toEqual([inThisCombat, tokenHere.actor]);
	});
});
