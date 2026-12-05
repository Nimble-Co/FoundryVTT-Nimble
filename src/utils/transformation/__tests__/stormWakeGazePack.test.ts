import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { EffectNode, MoveNode, SavingThrowNode, UseItemNode } from '#types/effectTree.d.ts';
import type { OfferCard, OfferToken } from '#types/movement.js';
import { type Json, readItem } from '../../../../tests/fixtures/packContent.js';
import { reconcileMovementOffers, saverMoveOffers } from '../../movement/movementOffers.js';

const CIRCLE =
	'packs/classFeatures/core/stormshifter/stormshifter-subclasses/circle-of-fang-and-claw';
const STORM_WAKE = readItem(`${CIRCLE}/storm-wake.json`);
const GAZE = readItem(`${CIRCLE}/venomous-gaze.json`);

const RollGlobal = Roll as unknown as {
	replaceFormulaData?: (formula: string, data: Record<string, unknown>) => string;
	safeEval?: (expression: string) => number;
};
const original = { replace: RollGlobal.replaceFormulaData, safeEval: RollGlobal.safeEval };

beforeAll(() => {
	RollGlobal.replaceFormulaData = (formula, data) =>
		formula.replace(/@(\w+)/g, (_match, key: string) => String(data[key]));
	RollGlobal.safeEval = (expression) => {
		if (!/^[\d\s+\-*/().]+$/.test(expression)) throw new Error(`unsafe: ${expression}`);
		return Function(`"use strict"; return (${expression});`)() as number;
	};
});

afterAll(() => {
	RollGlobal.replaceFormulaData = original.replace;
	RollGlobal.safeEval = original.safeEval;
});

const rulesOfType = (item: Json, type: string) =>
	(item.system.rules as Json[]).filter((rule) => rule.type === type);
const steps = (item: Json) => item.system.activation.effects as EffectNode[];

const actor = (will: number, walk = 6) => ({
	getRollData: () => ({ will, speed: walk }),
	system: { attributes: { movement: { walk }, sizeCategory: 'medium' } },
});
const tokens: Record<string, OfferToken> = {
	'Scene.s.Token.kira': { name: 'Kira', actor: actor(3) },
	'Scene.s.Token.worg': { name: 'Worg', actor: actor(0, 8) },
};
const lookups = { resolveToken: (uuid: string) => tokens[uuid] ?? null, resolveActor: () => null };

/** The card of the item, used by Kira (WIL 3) against the Worg. */
function cardOf(item: Json): OfferCard {
	return {
		id: 'card',
		speaker: { scene: 's', token: 'kira', actor: 'a-kira' },
		system: {
			targets: ['Scene.s.Token.worg'],
			activation: { effects: steps(item) as never[] },
			movementOffers: [],
		},
	};
}

describe.each([
	['Storm Wake', STORM_WAKE, 'beast-of-the-pack', '3'],
	['Venomous Gaze', GAZE, 'beast-of-nightmares', '2'],
])('%s', (_name, item, form, mana) => {
	it('costs 1 action, its mana and 1 use of its 1/encounter pool, and no Beastshift charge', () => {
		const [pool] = rulesOfType(item, 'chargePool');

		expect(item.system.activation.cost).toMatchObject({ type: 'action', quantity: 1 });
		expect(rulesOfType(item, 'resourceCost')).toEqual([
			expect.objectContaining({ kind: 'mana', amount: mana }),
		]);
		expect(pool).toMatchObject({
			max: '1',
			initial: 'max',
			recoveries: [
				{ trigger: 'encounterStart', mode: 'refresh', value: '1' },
				{ trigger: 'encounterEnd', mode: 'refresh', value: '1' },
			],
		});
		expect(rulesOfType(item, 'chargeConsumer')).toEqual([
			expect.objectContaining({ poolIdentifier: pool.identifier, cost: '1', allowFree: false }),
		]);
	});

	it('first uses its form before the card, free of its action and its charge, also in the same form', () => {
		expect(steps(item)[0]).toMatchObject({
			type: 'useItem',
			when: 'beforeCard',
			items: [expect.objectContaining({ identifier: form })],
			freeOf: ['action', 'uses'],
			noTempHp: false,
			notCurrentForm: false,
		});
	});
});

describe('Storm Wake', () => {
	it('offers a teleport of up to 12 spaces in a straight line, anywhere in range', () => {
		const [teleport] = reconcileMovementOffers(cardOf(STORM_WAKE), lookups);
		const node = steps(STORM_WAKE).find((step) => step.type === 'move') as MoveNode;

		expect(teleport).toMatchObject({
			tokenUuid: 'Scene.s.Token.kira',
			kind: 'teleport',
			spaces: 12,
			sightOnly: false,
		});
		expect(node).toMatchObject({ recipient: 'self', upTo: true, cardText: 'in a straight line' });
	});

	it('rolls WIL d8 lightning once from the card, with no miss and no crit', () => {
		const damage = steps(STORM_WAKE).find((step) => step.type === 'damage');

		expect(damage).toMatchObject({
			damageType: 'lightning',
			formula: '(@will)d8',
			canMiss: false,
			canCrit: false,
			deferredRoll: true,
			on: { hit: [expect.objectContaining({ type: 'damageOutcome', outcome: 'fullDamage' })] },
		});
	});
});

describe('Venomous Gaze', () => {
	const save = () => steps(GAZE).find((step) => step.type === 'savingThrow') as SavingThrowNode;

	it("asks for a WIL save with disadvantage at the hero DC, again after each failure, until Can't Move Closer", () => {
		expect(save()).toMatchObject({
			savingThrowType: 'will',
			rollMode: -1,
			repeat: true,
			stopText: "Can't Move Closer",
		});
		expect(save().saveDC ?? '').toBe('');
	});

	it('pulls each creature that fails up to 2xWIL toward the hero, once for each failed save', () => {
		const first = saverMoveOffers(
			cardOf(GAZE),
			{
				saveNodeId: save().id,
				messageId: 'save1',
				tokenUuid: 'Scene.s.Token.worg',
				outcome: 'fail',
			},
			lookups,
		);
		const card = {
			...cardOf(GAZE),
			system: { ...cardOf(GAZE).system, movementOffers: first ?? [] },
		};
		const second = saverMoveOffers(
			card,
			{
				saveNodeId: save().id,
				messageId: 'save2',
				tokenUuid: 'Scene.s.Token.worg',
				outcome: 'fail',
			},
			lookups,
		);
		const pull = save().on?.failedSave?.[0] as MoveNode;

		expect(pull).toMatchObject({
			kind: 'forced',
			recipient: 'savers',
			direction: 'toward',
			upTo: true,
		});
		expect(first).toEqual([expect.objectContaining({ kind: 'forced', spaces: 6, name: 'Worg' })]);
		expect(second).toHaveLength(2);
	});

	it('ends with a Sting button, free of its action only, for the table to check the space', () => {
		const sting = steps(GAZE).at(-1) as UseItemNode;

		expect(sting).toMatchObject({
			type: 'useItem',
			when: 'button',
			items: [expect.objectContaining({ identifier: 'sting' })],
			freeOf: ['action'],
			text: 'If the creature is in your space',
		});
	});
});
