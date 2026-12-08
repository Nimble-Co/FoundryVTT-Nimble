import { describe, expect, it } from 'vitest';
import { type Json, readItem } from '../../../../tests/fixtures/packContent.js';

const WINDBORNE = readItem(
	'packs/classFeatures/core/stormshifter/stormshifter-subclasses/circle-of-fang-and-claw/windborne-protector.json',
);

const rulesOfType = (type: string) =>
	(WINDBORNE.system.rules as Json[]).filter((rule) => rule.type === type);

describe('Windborne Protector', () => {
	const [row] = rulesOfType('defendOption');
	const [pool] = rulesOfType('chargePool');

	it('is one Interpose and Defend row that works up to 12 spaces away, with no reminder for the table', () => {
		expect(rulesOfType('defendOption')).toHaveLength(1);
		expect(row).toMatchObject({
			way: 'freeDefend',
			withInterpose: true,
			interposeRange: '12',
			reminder: '',
		});
	});

	it('becomes a Fearsome Beast first', () => {
		expect(row.items).toEqual([expect.objectContaining({ identifier: 'fearsome-beast' })]);
	});

	it('costs 1 action, 2 mana and its 1/encounter use, once for all of it', () => {
		expect(row).toMatchObject({
			actionCost: 1,
			manaCost: 2,
			woundCost: 0,
			chargePoolIdentifier: pool.identifier,
			chargeCost: 1,
		});
		expect(pool).toMatchObject({
			scope: 'item',
			max: '1',
			initial: 'max',
			recoveries: [
				{ trigger: 'encounterStart', mode: 'refresh', value: '1' },
				{ trigger: 'encounterEnd', mode: 'refresh', value: '1' },
			],
		});
	});
});
