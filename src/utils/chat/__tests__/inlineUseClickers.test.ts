import { describe, expect, it } from 'vitest';
import type { EffectNode } from '#types/effectTree.js';
import { type ClickerLookup, clickersOf, isViewersStep, useParts } from '../inlineUseClickers.js';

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

	it('gives a condition, a Wound, an end of conditions, healing and a push on a target to its owners', () => {
		for (const type of ['applyEffect', 'wound', 'endConditions', 'healing', 'move']) {
			const node = step(type, { recipient: 'targets' });
			expect(clickersOf(node, {}, lookup([], ['p2']))).toEqual({ gm: true, userIds: [] });
			expect(clickersOf(node, {}, lookup(['p3'], ['p2']))).toEqual({ gm: false, userIds: ['p3'] });
		}
		const savers = step('applyEffect', { recipient: 'savers' });
		expect(clickersOf(savers, {}, lookup([], ['p2']))).toEqual({ gm: true, userIds: [] });
	});

	it('gives the steps on the user to the player of the use, or to the GM when there is none', () => {
		const onUser = [
			...['applyEffect', 'wound', 'endConditions', 'healing', 'move'].map((type) =>
				step(type, { recipient: 'self' }),
			),
			step('useItem'),
		];
		for (const node of onUser) {
			expect(clickersOf(node, {}, lookup(['p3'], ['p2']))).toEqual({ gm: false, userIds: ['p2'] });
			expect(clickersOf(node, {}, lookup(['p3'], []))).toEqual({ gm: true, userIds: [] });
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

describe('useParts', () => {
	it('puts the steps of the same users in one part, and the area with the player of the use', () => {
		const parts = useParts({}, lookup(['p3'], ['p2']));
		expect(parts.partOf(step('damage'))).toBe(
			parts.partOf(step('wound', { recipient: 'targets' })),
		);
		expect(parts.partOf(step('healing', { recipient: 'self' }))).toBe(parts.areaPart);
		expect(parts.partOf(step('damage'))).not.toBe(parts.areaPart);
	});

	it('gives every step and the area to the GM part when no player is in the use', () => {
		const parts = useParts({}, lookup([], []));
		expect(parts.partOf(step('damage'))).toBe(parts.areaPart);
		expect(parts.partOf(step('useItem'))).toBe(parts.areaPart);
	});
});
