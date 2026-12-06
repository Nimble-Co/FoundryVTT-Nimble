import { describe, expect, it } from 'vitest';
import type { CardEvent } from '#types/cardEvent.d.ts';
import { lineWaits, splitByWaiting } from '../eventsFold.js';

const line = (id: string, action?: object, fields: Partial<CardEvent> = {}): CardEvent =>
	({
		id,
		kind: 'effectEnded',
		text: { key: id },
		at: 1,
		...(action ? { action } : {}),
		...fields,
	}) as CardEvent;
const noUse = () => false;

describe('lineWaits', () => {
	it('waits while a line action asks for a click', () => {
		for (const kind of [
			'tempHpChoice',
			'escapeRuling',
			'turnDamage',
			'zeroHp',
			'stackGain',
			'waitingEnd',
			'emptyPool',
			'critDiceSave',
			'freeUse',
		]) {
			expect(lineWaits(line(kind, { kind, state: 'waiting' }), noUse)).toBe(true);
		}
		expect(lineWaits(line('using', { kind: 'freeUse', state: 'using' }), noUse)).toBe(true);
		expect(lineWaits(line('save', { kind: 'saveRequest', state: 'waiting' }), noUse)).toBe(true);
	});

	it('does not wait once the click is done, for a rolled save, an Undo or a plain line', () => {
		expect(lineWaits(line('dealt', { kind: 'turnDamage', state: 'dealt' }), noUse)).toBe(false);
		expect(lineWaits(line('used', { kind: 'freeUse', state: 'used' }), noUse)).toBe(false);
		expect(
			lineWaits(
				line('rolled', { kind: 'saveRequest', state: 'waiting', saveMessageId: 's' }),
				noUse,
			),
		).toBe(false);
		expect(lineWaits(line('undo', { kind: 'undoEnd', row: {} }), noUse)).toBe(false);
		expect(lineWaits(line('plain'), noUse)).toBe(false);
	});

	it('waits for a move offer that is open, and for an Inline Use that waits', () => {
		const move = (state: string) => line('move', { kind: 'movementOffer', offers: [{ state }] });
		expect(lineWaits(move('open'), noUse)).toBe(true);
		expect(lineWaits(move('taken'), noUse)).toBe(false);
		const use = line('use', undefined, { useId: 'u1' });
		expect(lineWaits(use, (id) => id === 'u1')).toBe(true);
		expect(lineWaits(use, noUse)).toBe(false);
	});
});

describe('splitByWaiting', () => {
	it('keeps the order of the lines in each part', () => {
		const lines = [
			line('a', { kind: 'freeUse', state: 'used' }),
			line('b', { kind: 'freeUse', state: 'waiting' }),
			line('c'),
			line('d', { kind: 'turnDamage', state: 'waiting' }),
		];
		const { waiting, done } = splitByWaiting(lines, noUse);
		expect(waiting.map(({ id }) => id)).toEqual(['b', 'd']);
		expect(done.map(({ id }) => id)).toEqual(['a', 'c']);
	});
});
