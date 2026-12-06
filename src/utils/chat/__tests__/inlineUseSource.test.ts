import { describe, expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import { inlineUseSource } from '../inlineUseSource.js';

describe('inlineUseSource', () => {
	it('keeps the card data of the use as plain data, with its rolls as data and its id', () => {
		const roll = { toJSON: () => ({ class: 'Roll', formula: '1d6', total: 4 }) };
		const chatData = {
			author: 'player1',
			sound: 'sounds/dice.wav',
			type: 'base',
			rolls: [roll],
			system: { actorName: 'Hero', activation: { effects: [] } },
			flags: { [SYSTEM_ID]: { itemUuid: 'Actor.a.Item.b' } },
		};

		const source = inlineUseSource(chatData, 'use1');

		expect(source).toMatchObject({
			_id: 'use1',
			author: 'player1',
			type: 'base',
			system: { actorName: 'Hero', activation: { effects: [] } },
			flags: { [SYSTEM_ID]: { itemUuid: 'Actor.a.Item.b' }, 'dice-so-nice': { skip: true } },
		});
		expect(source.rolls).toEqual([JSON.stringify({ class: 'Roll', formula: '1d6', total: 4 })]);
		expect(source).not.toHaveProperty('sound');
		expect(typeof source.timestamp).toBe('number');
	});
});
