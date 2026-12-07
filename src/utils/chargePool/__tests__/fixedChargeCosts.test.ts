import { describe, expect, it } from 'vitest';
import { fixedChargeCostsOf } from '../fixedChargeCosts.js';

const pool = {
	type: 'chargePool',
	id: 'pool',
	identifier: 'thrill',
	label: 'Thrill',
	scope: 'actor',
	max: '5',
	initial: 'max',
	recoveries: [],
};

function heroWith(consumer: object, type = 'character') {
	const rules = new Map<string, object>([
		['0', pool],
		[
			'1',
			{
				type: 'chargeConsumer',
				id: 'c',
				poolIdentifier: 'thrill',
				poolScope: 'actor',
				...consumer,
			},
		],
	]);
	const item = { id: 'i', name: 'Shot', rules, flags: {} };
	const actor = {
		type,
		items: { contents: [item], get: () => item },
		getRollData: () => ({}),
		getDomain: () => new Set<string>(),
		flags: {},
	};
	Object.assign(item, { actor });
	return { actor, item };
}

describe('fixedChargeCostsOf', () => {
	it('lists what a use spends by itself, with what is left', () => {
		const { actor, item } = heroWith({ cost: '2' });
		expect(fixedChargeCostsOf(actor, item)).toEqual([
			expect.objectContaining({ label: 'Thrill', amount: 2 }),
		]);
	});

	it('leaves out a cost the player picks', () => {
		const { actor, item } = heroWith({ cost: '1', costMode: 'variable' });
		expect(fixedChargeCostsOf(actor, item)).toEqual([]);
	});

	it('leaves out a cost that is spent from a button on the attack card', () => {
		const { actor, item } = heroWith({ cost: '1', cardOffer: 'hit' });
		expect(fixedChargeCostsOf(actor, item)).toEqual([]);
	});

	it('leaves out a cost that allows a use with no charge, when the use is free', () => {
		const { actor, item } = heroWith({ cost: '1', allowFree: true });
		expect(fixedChargeCostsOf(actor, item)).toHaveLength(1);
		expect(fixedChargeCostsOf(actor, item, { freeUse: true })).toEqual([]);
		const always = heroWith({ cost: '1' });
		expect(fixedChargeCostsOf(always.actor, always.item, { freeUse: true })).toHaveLength(1);
	});

	it('has nothing for a creature that is not a hero', () => {
		const { actor, item } = heroWith({ cost: '2' }, 'npc');
		expect(fixedChargeCostsOf(actor, item)).toEqual([]);
	});
});
