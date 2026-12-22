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

function prepare(
	actor: ReturnType<typeof hero>,
	value: string,
	label = 'Song of Rest',
	uuid = 'Actor.Lia.Item.song',
) {
	createItemRule(FieldRestBonusRule, 'fieldRestBonus', { id: 'song', value, label }, actor, {
		uuid,
	}).prePrepareData();
	return actor.system.attributes.fieldRestBonuses;
}

describe('FieldRestBonusRule', () => {
	it('lists its HP, its name and the creature that gave it', () => {
		expect(prepare(hero(), '@will')).toEqual([
			{ id: 'Actor.Lia.Item.song.song', label: 'Song of Rest', source: 'Lia', amount: 3 },
		]);
	});

	it('takes the item name when it has no label', () => {
		expect(prepare(hero(), '2', '')).toEqual([expect.objectContaining({ label: 'Test Item' })]);
	});

	it('lists nothing for 0 HP or less', () => {
		expect(prepare(hero(), '0')).toBeUndefined();
	});

	it('gives each copy of the same rule its own id, as from two Songweavers', () => {
		const actor = hero();
		prepare(actor, '3', 'Song of Rest', 'Actor.Brann.ActiveEffect.first');
		const listed = prepare(actor, '2', 'Song of Rest', 'Actor.Brann.ActiveEffect.second');

		expect(new Set(listed?.map((bonus) => (bonus as { id: string }).id)).size).toBe(2);
	});
});
