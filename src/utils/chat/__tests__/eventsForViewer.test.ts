import { describe, expect, it } from 'vitest';
import type { CardEvent } from '#types/cardEvent.d.ts';
import { eventsForViewer } from '../eventsForViewer.js';

const line = (id: string, fields: Partial<CardEvent> = {}): CardEvent =>
	({ id, kind: 'effectEnded', text: { key: id }, at: 1, ...fields }) as CardEvent;

const lines = [
	line('use', { kind: 'freeUse', useId: 'use1' }),
	line('button', {
		kind: 'freeUse',
		action: { kind: 'freeUse', holderUuid: 'Actor.tessa' } as never,
	}),
	line('move', {
		kind: 'movementOffer',
		action: { kind: 'movementOffer', offers: [{ tokenUuid: 'Scene.s.Token.tessa' }] } as never,
	}),
	line('ended', {
		action: { kind: 'undoEnd', row: { holderUuid: 'Actor.goblin' } } as never,
	}),
	line('crit', {
		kind: 'critDiceSave',
		action: { kind: 'critDiceSave', actorUuid: 'Actor.tessa' } as never,
	}),
	line('plain', { kind: 'healthState' }),
	line('about', { kind: 'interpose', about: ['Scene.s.Token.tessa', 'Scene.s.Token.bram'] }),
];
const useActor = (useId: string) => (useId === 'use1' ? 'Actor.tessa' : null);
const tessasOwner = (uuid: string) => uuid === 'Actor.tessa' || uuid === 'Scene.s.Token.tessa';
const ids = (events: CardEvent[]) => events.map(({ id }) => id);

describe('eventsForViewer', () => {
	it('gives a GM every line', () => {
		expect(ids(eventsForViewer(lines, { isGM: true, owns: () => false }, useActor))).toEqual(
			ids(lines),
		);
	});

	it('gives a player only the lines about a creature they own', () => {
		expect(ids(eventsForViewer(lines, { isGM: false, owns: tessasOwner }, useActor))).toEqual([
			'use',
			'button',
			'move',
			'crit',
			'about',
		]);
	});

	it('gives a player a line that is about their creature, with no button for them', () => {
		const bramsOwner = (uuid: string) => uuid === 'Scene.s.Token.bram';
		expect(ids(eventsForViewer(lines, { isGM: false, owns: bramsOwner }, useActor))).toEqual([
			'about',
		]);
	});

	it('gives a player who owns no creature of the card no line', () => {
		expect(eventsForViewer(lines, { isGM: false, owns: () => false }, useActor)).toEqual([]);
	});
});
