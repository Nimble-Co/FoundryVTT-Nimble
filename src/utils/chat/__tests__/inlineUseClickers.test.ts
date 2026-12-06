import { describe, expect, it } from 'vitest';
import type { EffectNode } from '#types/effectTree.js';
import { type ClickerLookup, clickersOf, isViewersStep } from '../inlineUseClickers.js';

const step = (type: string, fields: Record<string, unknown> = {}) =>
	({ id: type, type, parentNode: null, parentContext: null, ...fields }) as unknown as EffectNode;

const lookup = (targetPlayers: string[], usePlayers: string[]): ClickerLookup => ({
	targetPlayers: () => targetPlayers,
	usePlayers: () => usePlayers,
});

describe('clickersOf', () => {
	it('gives the damage and the save to the GM when no player owns a target', () => {
		const at = lookup([], ['p2']);
		expect(clickersOf(step('damage'), {}, at)).toEqual({ gm: true, userIds: [] });
		expect(clickersOf(step('savingThrow'), {}, at)).toEqual({ gm: true, userIds: [] });
	});

	it('gives the damage and the save to the players who own a target', () => {
		const at = lookup(['p3'], ['p2']);
		expect(clickersOf(step('damage'), {}, at)).toEqual({ gm: false, userIds: ['p3'] });
		expect(clickersOf(step('savingThrow'), {}, at)).toEqual({ gm: false, userIds: ['p3'] });
	});

	it('gives every other step to the player of the use, or to the GM when there is none', () => {
		for (const type of ['applyEffect', 'wound', 'endConditions', 'healing', 'move', 'useItem']) {
			expect(clickersOf(step(type), {}, lookup([], ['p2']))).toEqual({
				gm: false,
				userIds: ['p2'],
			});
			expect(clickersOf(step(type), {}, lookup([], []))).toEqual({ gm: true, userIds: [] });
		}
	});
});

describe('isViewersStep', () => {
	it('is the GM step for a GM, and a player step for that player only', () => {
		const gm = { gm: true, userIds: [] };
		const p2 = { gm: false, userIds: ['p2'] };
		expect(isViewersStep(gm, { id: 'g', isGM: true })).toBe(true);
		expect(isViewersStep(p2, { id: 'g', isGM: true })).toBe(false);
		expect(isViewersStep(p2, { id: 'p2', isGM: false })).toBe(true);
		expect(isViewersStep(p2, { id: 'p3', isGM: false })).toBe(false);
		expect(isViewersStep(gm, { id: 'p2', isGM: false })).toBe(false);
	});
});
