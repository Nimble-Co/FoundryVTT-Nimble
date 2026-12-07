import { describe, expect, it } from 'vitest';
import { droppedData } from '../droppedData.js';

describe('droppedData', () => {
	const transfer = (text: string) => ({
		getData: (type: string) => (type === 'text/plain' ? text : ''),
	});

	it('reads the Foundry drag data of an item', () => {
		const item = transfer('{"type":"Item","uuid":"Compendium.x.Item.y"}');

		expect(droppedData(item, 'Item')).toEqual({ type: 'Item', uuid: 'Compendium.x.Item.y' });
		expect(droppedData(item, 'Actor')).toBeNull();
	});

	it('reads the Foundry drag data of an actor', () => {
		const actor = transfer('{"type":"Actor","uuid":"Actor.x"}');

		expect(droppedData(actor, 'Actor')).toEqual({ type: 'Actor', uuid: 'Actor.x' });
		expect(droppedData(actor, 'Item')).toBeNull();
	});

	it('gives null for other drag data, text that is not JSON, or no data', () => {
		expect(droppedData(transfer('{"type":"ActiveEffect","uuid":"a"}'), 'Item')).toBeNull();
		expect(droppedData(transfer('Longsword'), 'Item')).toBeNull();
		expect(droppedData(null, 'Item')).toBeNull();
	});
});
