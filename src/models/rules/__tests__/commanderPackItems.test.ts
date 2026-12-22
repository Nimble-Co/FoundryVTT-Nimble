import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MovementRecord, MovementTriggerOptions } from '#types/movement.js';
import {
	allSteps,
	expectAtRoot,
	expectNewIds,
	type Json,
	readItem,
} from '../../../../tests/fixtures/packContent.js';
import { inCombat } from '../../../../tests/fixtures/pools.js';
import { RULE_CLASSES } from '../../../config/ruleClasses.js';
import { validateItemChargeConsumption } from '../../../utils/chargePool/chargePoolConsume.js';
import { ChargePoolRuleConfig } from '../../../utils/chargePool/chargePoolRuleConfig.js';
import {
	applyRecoveryTriggersToPools,
	buildEffectiveChargePoolMap,
} from '../../../utils/chargePool/helpers.js';
import type { CharacterActorLike } from '../../../utils/chargePool/types.js';
import { matchMovementTrigger } from '../../../utils/movement/matchMovementTrigger.js';
import { resolveMoveDistance } from '../../../utils/movement/resolveMoveDistance.js';

const COMMANDER = 'packs/classFeatures/core/commander';
const FILES = {
	reposition: `${COMMANDER}/commanders-order/reposition.json`,
	flashstep: `${COMMANDER}/commander-subclasses/spellblade/flashstep.json`,
	advance: `${COMMANDER}/commander-subclasses/champion-of-the-vanguard/advance.json`,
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
		expectNewIds(item);
	});
});

it('Reposition! and Flashstep use different step ids', () => {
	const ids = [FILES.reposition, FILES.flashstep].flatMap((file) =>
		movesOf(readItem(file)).map((move) => move.id),
	);
	expect(new Set(ids).size).toBe(ids.length);
});

describe('Advance!', () => {
	const item = readItem(FILES.advance);
	const rules = item.system.rules as Json[];
	const ofType = (type: string) => rules.filter((rule) => rule.type === type);

	function ownedCopy(current?: number) {
		const flags =
			current === undefined
				? {}
				: {
						[ChargePoolRuleConfig.flagScope]: {
							[ChargePoolRuleConfig.flagKey]: {
								advance: { current, max: 1, seeded: true },
							},
						},
					};
		const feature: Json = {
			id: item._id,
			name: item.name,
			uuid: `Item.${item._id}`,
			rules: new Map(
				rules.map((rule, index) => [String(index), { ...rule, appliesTo: () => true }]),
			),
			flags,
		};
		const actor = {
			type: 'character',
			uuid: 'Actor.commander',
			system: { levelUpHistory: [] },
			items: {
				contents: [feature],
				get: (id: string) => (id === feature.id ? feature : undefined),
			},
			flags: {},
			getRollData: () => ({ level: 3 }),
		} as unknown as CharacterActorLike;
		feature.actor = actor;
		inCombat(actor);
		return { actor, feature };
	}

	it('has only rules with known fields', () => {
		for (const rule of rules) {
			const ruleClass = RULE_CLASSES[rule.type as keyof typeof RULE_CLASSES];
			expect(ruleClass, rule.type).toBeDefined();
			const schema = ruleClass.defineSchema() as Record<string, unknown>;
			expect(Object.keys(rule).filter((key) => !(key in schema))).toEqual([]);
		}
	});

	it('is 1/round: one use, spent by each use', () => {
		expect(ofType('chargePool')).toEqual([
			expect.objectContaining({ identifier: 'advance', scope: 'item', max: '1', initial: 'max' }),
		]);
		expect(ofType('chargeConsumer')).toEqual([
			expect.objectContaining({ poolIdentifier: 'advance', poolScope: 'item', cost: '1' }),
		]);
		expect(validateItemChargeConsumption(ownedCopy().feature as never).ok).toBe(true);
		expect(validateItemChargeConsumption(ownedCopy(0).feature as never).failure).toMatchObject({
			code: 'insufficientCharges',
			poolIdentifier: 'advance',
		});
	});

	it('comes back when your own turn starts, and not on another turn', () => {
		const { actor } = ownedCopy(0);
		const pools = buildEffectiveChargePoolMap(actor);
		const current = (map: typeof pools) =>
			Object.values(map).find((pool) => pool.identifier === 'advance')?.current;
		expect(current(pools)).toBe(0);
		expect(current(applyRecoveryTriggersToPools(actor, pools, ['onTurnStart']))).toBe(1);
		expect(current(applyRecoveryTriggersToPools(actor, pools, ['onAnyTurnStart']))).toBe(0);
		expect(current(applyRecoveryTriggersToPools(actor, pools, ['onRoundStart']))).toBe(0);
	});

	describe('the offer after a move', () => {
		const [trigger, ...more] = ofType('movementTrigger');
		const GRID = 100;
		const grid = {
			isGridless: false,
			size: GRID,
			distance: 1,
			measurePath([from, to]: { i: number; j: number }[]) {
				return { distance: Math.max(Math.abs(from.i - to.i), Math.abs(from.j - to.j)) };
			},
		};
		const token = (gx: number, gy: number, disposition: number) => {
			const doc = {
				id: `token${gx}-${gy}-${disposition}`,
				x: gx * GRID,
				y: gy * GRID,
				width: 1,
				height: 1,
				disposition,
				hidden: false,
				actor: {},
				parent: { grid },
				getOccupiedGridSpaceOffsets(data?: { x?: number; y?: number }) {
					return [
						{ i: Math.floor((data?.y ?? doc.y) / GRID), j: Math.floor((data?.x ?? doc.x) / GRID) },
					];
				},
			};
			return doc as unknown as TokenDocument;
		};
		const moved = (mover: TokenDocument, path: [number, number][], kind = 'regular') => {
			const positions = path.map(([gx, gy]) => ({ x: gx * GRID, y: gy * GRID }));
			return {
				token: mover,
				actor: null,
				kind,
				origin: positions[0],
				stop: positions.at(-1),
				path: positions,
				spaces: path.length - 1,
				spacesThisTurn: path.length - 1,
			} as unknown as MovementRecord;
		};
		const options = trigger as unknown as MovementTriggerOptions;

		it('is one Movement Trigger on your own move toward an enemy', () => {
			expect(more).toEqual([]);
			expect(trigger).toEqual(
				expect.objectContaining({
					event: 'selfMoved',
					creature: 'enemy',
					geometry: 'movedToward',
					kinds: ['regular', 'free'],
					minTargets: 1,
				}),
			);
		});

		it('names the enemy you moved toward, and not the one you moved away from', () => {
			const self = token(0, 0, 1);
			const ahead = token(5, 0, -1);
			const behind = token(-3, 0, -1);
			const ally = token(4, 0, 1);
			const scene = [self, ahead, behind, ally];
			const toward = moved(self, [
				[0, 0],
				[1, 0],
				[2, 0],
			]);
			expect(matchMovementTrigger(toward, self, true, options, scene)).toEqual({
				targets: [ahead],
			});
			const away = moved(self, [
				[0, 0],
				[0, 3],
			]);
			expect(matchMovementTrigger(away, self, true, options, [self, ahead])).toBeNull();
		});

		it('makes no offer when you are pushed toward an enemy', () => {
			const self = token(0, 0, 1);
			const ahead = token(5, 0, -1);
			const pushed = moved(
				self,
				[
					[0, 0],
					[2, 0],
				],
				'forced',
			);
			expect(matchMovementTrigger(pushed, self, true, options, [self, ahead])).toBeNull();
		});
	});

	it('keeps the advantage it ships with', () => {
		const [effect] = item.effects as Json[];
		expect(effect?.system.rules).toEqual([
			expect.objectContaining({ type: 'heldRoll', heldKind: 'advantage', meleeOnly: true }),
		]);
	});

	it('gives each new rule a unique 16 character id', () => {
		const ids = rules.map((rule) => rule.id);
		for (const id of ids) expect(String(id)).toMatch(/^[A-Za-z0-9]{16}$/);
		expect(new Set(ids).size).toBe(ids.length);
	});
});
