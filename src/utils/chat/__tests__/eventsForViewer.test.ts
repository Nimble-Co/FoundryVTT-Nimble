import { describe, expect, it } from 'vitest';
import type { CardEvent } from '#types/cardEvent.d.ts';
import { stackGainEvent } from '../../actor/stackGainEvent.js';
import { poolGainEvent, poolRollEvent } from '../../dicePool/poolEvents.js';
import { endedEffectEvent } from '../../lastsUntil/endedEffectEvent.js';
import { eventsForViewer } from '../eventsForViewer.js';
import { freeUseEvent } from '../freeUseFold.js';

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

describe('the lines about a creature with no button, for its player', () => {
	const tessasPlayer = { isGM: false, owns: (uuid: string) => uuid === 'Actor.tessa' };
	const seen = (event: CardEvent) => eventsForViewer([event], tessasPlayer, () => null).length;
	const tessa = { uuid: 'Actor.tessa', name: 'Tessa' };

	it('shows the end of a Form, which has no Undo', () => {
		const row = {
			holderUuid: tessa.uuid,
			holderName: tessa.name,
			effectId: 'form',
			name: 'Beast of the Pack',
			img: '',
			sourceName: 'Beastshift',
			effect: { system: { form: { creature: { name: 'Wolf' } } } },
		};

		expect(seen(endedEffectEvent(row, 1))).toBe(1);
	});

	it('shows a stack count with nothing to gain', () => {
		const reached = { count: 3, stackedName: 'Charged', gainedName: '' };

		expect(seen(stackGainEvent(tessa, reached as never, 1))).toBe(1);
	});

	it('shows the pool dice that an item of the creature rolled', () => {
		const item = { name: 'Rage', uuid: 'Actor.tessa.Item.rage', img: null, actor: tessa };

		expect(seen(poolRollEvent(item, 'Fury Dice', [4]))).toBe(1);
	});

	it('shows a pool gain of the creature', () => {
		expect(seen(poolGainEvent({ name: 'Rage' }, 'Gained a Fury Die', tessa))).toBe(1);
	});

	it('shows a free use that has no steps to open', () => {
		const line = freeUseEvent({
			actorName: tessa.name,
			actorUuid: tessa.uuid,
			item: { name: 'Swiftshift' },
			reason: { key: 'NIMBLE.useItemStep.reason', data: { feature: 'Beastshift' } },
		});

		expect(seen(line)).toBe(1);
	});
});
