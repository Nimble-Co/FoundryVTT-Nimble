import { describe, expect, it } from 'vitest';
import { createItemRule } from '../../../../tests/fixtures/rules.js';
import { FieldRestBonusRule } from '../fieldRestBonus.js';

function hero() {
	return {
		name: 'Lia',
		type: 'character',
		system: { attributes: {} as { fieldRestBonuses?: unknown[] } },
		getRollData: () => ({ will: 3 }),
		getDomain: () => [],
	};
}

function prepare(actor: ReturnType<typeof hero>, value: string, label = 'Song of Rest') {
	createItemRule(
		FieldRestBonusRule,
		'fieldRestBonus',
		{ id: 'song', value, label },
		actor,
	).prePrepareData();
	return actor.system.attributes.fieldRestBonuses;
}

describe('FieldRestBonusRule', () => {
	it('lists its HP, its name and the creature that gave it', () => {
		expect(prepare(hero(), '@will')).toEqual([
			{ id: 'song', label: 'Song of Rest', source: 'Lia', amount: 3 },
		]);
	});

	it('takes the item name when it has no label', () => {
		expect(prepare(hero(), '2', '')).toEqual([expect.objectContaining({ label: 'Test Item' })]);
	});

	it('lists nothing for 0 HP or less', () => {
		expect(prepare(hero(), '0')).toBeUndefined();
		expect(prepare(hero(), '-1')).toBeUndefined();
	});
});
