import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	expectAtRoot,
	type Json,
	readItem,
	rootSteps,
	stepApplying,
} from '../../../../tests/fixtures/packContent.js';
import { resolveMoveDistance } from '../../../utils/movement/resolveMoveDistance.js';

const CHEAT = 'packs/classFeatures/core/the-cheat';
const FILES = {
	imOuttaHere: `${CHEAT}/underhanded-abilities/im-outta-here.json`,
};

// The shared Roll mock has no formula helpers; give it the two the move distance uses.
const RollGlobal = Roll as unknown as {
	replaceFormulaData?: (formula: string, data: Record<string, unknown>) => string;
	safeEval?: (expression: string) => number;
};
const original = { replace: RollGlobal.replaceFormulaData, safeEval: RollGlobal.safeEval };

beforeAll(() => {
	RollGlobal.replaceFormulaData = (formula, data) =>
		formula.replace(/@(\w+)/g, (_match, key: string) => String(data[key] ?? 0));
	RollGlobal.safeEval = (expression) => {
		if (!/^[\d\s+\-*/().]+$/.test(expression.replaceAll('floor', ''))) {
			throw new Error(`unsafe: ${expression}`);
		}
		return Function('floor', `"use strict"; return (${expression});`)(Math.floor) as number;
	};
});

afterAll(() => {
	RollGlobal.replaceFormulaData = original.replace;
	RollGlobal.safeEval = original.safeEval;
});

describe("I'm Outta Here!", () => {
	const item = readItem(FILES.imOuttaHere);
	const moves = rootSteps(item).filter((node) => node.type === 'move');

	it('offers you a free move after the Invisible step', () => {
		expect(moves).toHaveLength(1);
		const move = moves[0] as Json;
		expect(move).toMatchObject({ kind: 'free', recipient: 'self', direction: 'any' });
		expectAtRoot(item, move);

		const invisible = stepApplying(item, 'zsVyKnhDFlxwDX9R');
		const order = rootSteps(item).map((node) => node.id);
		expect(order.indexOf(move.id)).toBeGreaterThan(order.indexOf(invisible.id));
	});

	it('moves up to half your speed, rounded down', () => {
		const move = moves[0] as Json;
		const hero = (walk: number) => ({
			getRollData: () => ({}),
			system: { attributes: { movement: { walk }, sizeCategory: 'medium' } },
		});

		expect(resolveMoveDistance(move as never, hero(6) as never, hero(6) as never)).toBe(3);
		expect(resolveMoveDistance(move as never, hero(7) as never, hero(7) as never)).toBe(3);
	});
});
