import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	allSteps,
	expectAtRoot,
	type Json,
	readItem,
} from '../../../../tests/fixtures/packContent.js';
import { resolveMoveDistance } from '../../../utils/movement/resolveMoveDistance.js';

const COMMANDER = 'packs/classFeatures/core/commander';
const FILES = {
	reposition: `${COMMANDER}/commanders-order/reposition.json`,
	flashstep: `${COMMANDER}/commander-subclasses/spellblade/flashstep.json`,
};

// The shared Roll mock has no formula helpers; give it the two the distance uses.
const RollGlobal = Roll as unknown as {
	replaceFormulaData?: (formula: string, data: Record<string, unknown>) => string;
	safeEval?: (expression: string) => number;
};
const original = { replace: RollGlobal.replaceFormulaData, safeEval: RollGlobal.safeEval };

beforeAll(() => {
	RollGlobal.replaceFormulaData = (formula, data) =>
		formula.replace(/@(\w+)/g, (_match, key: string) => String(data[key] ?? 0));
	RollGlobal.safeEval = (expression) => {
		if (!/^[\d\s+\-*/().]+$/.test(expression)) throw new Error(`unsafe: ${expression}`);
		return Function(`"use strict"; return (${expression});`)() as number;
	};
});

afterAll(() => {
	RollGlobal.replaceFormulaData = original.replace;
	RollGlobal.safeEval = original.safeEval;
});

const creature = (walk: number) => ({
	getRollData: () => ({}),
	system: { attributes: { movement: { walk }, sizeCategory: 'medium' } },
});

const movesOf = (item: Json) => allSteps(item).filter((node) => node.type === 'move');

describe.each([
	['Reposition!', FILES.reposition],
	['Flashstep', FILES.flashstep],
])('%s', (_name, file) => {
	const item = readItem(file);

	it('lets 1 ally move for free, up to their own speed', () => {
		const moves = movesOf(item);
		expect(moves).toHaveLength(1);
		const move = moves[0] as Json;
		expect(move).toEqual(
			expect.objectContaining({
				kind: 'free',
				recipient: 'targets',
				direction: 'any',
				ignoreDifficultTerrain: false,
				distanceBySize: {},
			}),
		);
		expectAtRoot(item, move);
		expect(item.system.activation.targets.count).toBe(1);
		expect(resolveMoveDistance(move as never, creature(4) as never, creature(7) as never)).toBe(7);
	});

	it('is an action, or a reaction on an ally turn', () => {
		expect(item.system.activation.cost).toEqual(
			expect.objectContaining({
				type: 'action',
				quantity: 1,
				isReaction: true,
				details: "on an ally's turn",
			}),
		);
	});

	it('has no other step, so a swap stays a drag on the table', () => {
		expect(allSteps(item).map((node) => node.type)).toEqual(['move']);
	});

	it('uses a new step id', () => {
		const [move] = movesOf(item);
		expect(String(move?.id)).toMatch(/^[A-Za-z0-9]{16}$/);
	});
});

it('Reposition! and Flashstep use different step ids', () => {
	const ids = [FILES.reposition, FILES.flashstep].flatMap((file) =>
		movesOf(readItem(file)).map((move) => move.id),
	);
	expect(new Set(ids).size).toBe(ids.length);
});
