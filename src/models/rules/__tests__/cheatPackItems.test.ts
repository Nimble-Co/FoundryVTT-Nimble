import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveMoveDistance } from '#utils/movement/resolveMoveDistance.js';
import {
	expectAtRoot,
	type Json,
	readItem,
	rootSteps,
	rulesOfType,
	stepApplying,
} from '../../../../tests/fixtures/packContent.js';
import { Predicate } from '../../../etc/Predicate.js';
import { SkillRollModeRule } from '../skillRollMode.js';

const CHEAT = 'packs/classFeatures/core/the-cheat';
const SILENT_BLADE = `${CHEAT}/the-cheat-subclasses/tools-of-the-silent-blade`;
const FILES = {
	imOuttaHere: `${CHEAT}/underhanded-abilities/im-outta-here.json`,
	professionalSkulker: `${SILENT_BLADE}/professional-skulker.json`,
	leaveNoTrace: `${SILENT_BLADE}/leave-no-trace.json`,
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
	const theMove = (): Json => {
		if (moves.length !== 1) throw new Error(`I'm Outta Here! has ${moves.length} move steps`);
		return moves[0] as Json;
	};

	it('has one free move step at the root that moves you', () => {
		const move = theMove();
		expect(move).toMatchObject({ kind: 'free', recipient: 'self', direction: 'any' });
		expectAtRoot(item, move);
	});

	it('offers the move after the Invisible step', () => {
		const invisible = stepApplying(item, 'zsVyKnhDFlxwDX9R');
		const order = rootSteps(item).map((node) => node.id);
		expect(order.indexOf(theMove().id)).toBeGreaterThan(order.indexOf(invisible.id));
	});

	it('moves up to half your speed, rounded down', () => {
		const move = theMove();
		expect(move.distance).toBe('floor(@speed / 2)');
		const hero = (walk: number) => ({
			getRollData: () => ({}),
			system: { attributes: { movement: { walk }, sizeCategory: 'medium' } },
		});

		expect(resolveMoveDistance(move as never, hero(6) as never, hero(6) as never)).toBe(3);
		expect(resolveMoveDistance(move as never, hero(7) as never, hero(7) as never)).toBe(3);
	});
});

describe('Professional Skulker and Leave No Trace', () => {
	function stealthAndMightModes(files: string[], tags: string[]) {
		const skills = { stealth: { defaultRollMode: 0 }, might: { defaultRollMode: 0 } };
		const actor = { system: { skills }, getDomain: () => tags };
		for (const file of files) {
			for (const data of rulesOfType(readItem(file).system.rules, 'skillRollMode')) {
				const parent = { isEmbedded: true, actor, getDomain: () => [] };
				const rule = new SkillRollModeRule(data as never, {
					parent: parent as never,
					strict: false,
				});
				Object.assign(rule, data, { predicate: new Predicate((data.predicate ?? {}) as never) });
				Object.defineProperty(rule, 'parent', { get: () => parent, configurable: true });
				rule.afterPrepareData();
			}
		}
		return { stealth: skills.stealth.defaultRollMode, might: skills.might.defaultRollMode };
	}

	const stealthRollMode = (files: string[], tags: string[]) =>
		stealthAndMightModes(files, tags).stealth;

	const silentBladeAtLevel11 = [FILES.leaveNoTrace, FILES.professionalSkulker];

	it('Leave No Trace gives advantage on Stealth at full health before level 11', () => {
		expect(stealthRollMode([FILES.leaveNoTrace], ['level:10', 'self:fullHp'])).toBe(1);
	});

	it('Leave No Trace gives no advantage below full health', () => {
		expect(stealthRollMode([FILES.leaveNoTrace], ['level:10'])).toBe(0);
	});

	it('Leave No Trace stops from level 11, when Professional Skulker replaces it', () => {
		expect(stealthRollMode([FILES.leaveNoTrace], ['level:11', 'self:fullHp'])).toBe(0);
	});

	it('Professional Skulker gives advantage on Stealth with no condition', () => {
		expect(stealthRollMode([FILES.professionalSkulker], ['level:11'])).toBe(1);
	});

	it('a level 11 Silent Blade gets advantage once, at full health or not', () => {
		expect(stealthRollMode(silentBladeAtLevel11, ['level:11', 'self:fullHp'])).toBe(1);
		expect(stealthRollMode(silentBladeAtLevel11, ['level:11'])).toBe(1);
	});

	it('changes no other skill', () => {
		expect(stealthAndMightModes(silentBladeAtLevel11, ['level:11', 'self:fullHp']).might).toBe(0);
		expect(stealthAndMightModes(silentBladeAtLevel11, ['level:10', 'self:fullHp']).might).toBe(0);
	});

	it('Professional Skulker gives a climb speed equal to your walk speed', () => {
		const [climb] = rulesOfType(readItem(FILES.professionalSkulker).system.rules, 'grantMovement');
		expect(climb).toMatchObject({ mode: 'climb', speed: '@attributes.movement.walk' });
	});
});
