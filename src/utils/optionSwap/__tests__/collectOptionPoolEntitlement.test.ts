import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildRealIndex, restoreMocks } from '../../../../tests/fixtures/classProgression.ts';
import findMissingLevelSelections from '../../classProgression/findMissingLevelSelections.ts';
import type { ClassFeatureIndex } from '../../classProgression/getClassFeatures.ts';
import type { HeldFeature } from '../collectHeldPicks.ts';
import collectOptionPoolEntitlement, {
	type OptionPoolEntitlement,
} from '../collectOptionPoolEntitlement.ts';
import collectSwappableOptions from '../collectSwappableOptions.ts';

/**
 * Drives the real compendium, so the pools and granted counts asserted here are the ones the
 * books print rather than a fixture's idea of them.
 */

let index: ClassFeatureIndex;

beforeAll(async () => {
	index = await buildRealIndex();
});

afterAll(() => {
	restoreMocks();
});

const DIE = 'Compendium.nimble.nimble-class-features.Item.WnKpJ8RvCb4mX2Qt';

function findPool(pools: OptionPoolEntitlement[], group: string) {
	return pools.find((pool) => pool.poolGroups.includes(group));
}

/** The real index with a group cut down to one member, which no shipped class pool is. */
function indexWithOneMember(group: string): ClassFeatureIndex {
	let kept: string | null = null;
	return new Map(
		[...index].map(([key, levels]) => [
			key,
			new Map(
				[...levels].map(([level, entries]) => [
					level,
					entries.filter((entry) => {
						if (entry.group !== group) return true;
						kept ??= entry.uuid;
						return entry.uuid === kept;
					}),
				]),
			),
		]),
	);
}

describe('collectOptionPoolEntitlement', () => {
	it('grants five picks from the merged Combat Ability pool of a level 9 Commander', async () => {
		const pools = await collectOptionPoolEntitlement(index, 'commander', 9, null);

		const merged = findPool(pools, 'combat-tactics');
		expect(merged?.poolGroups).toEqual(['commanders-orders', 'combat-tactics']);
		expect(merged?.grantedCount).toBe(5);
		expect(findPool(pools, 'weapon-mastery')?.grantedCount).toBe(1);
	});

	it('lists one slot per level that offers the merged Commander pool', async () => {
		const pools = await collectOptionPoolEntitlement(index, 'commander', 9, null);

		expect(findPool(pools, 'combat-tactics')?.slots).toEqual([
			{ level: 2, groups: ['commanders-orders'], count: 2, optionLabel: null },
			{ level: 4, groups: ['combat-tactics'], count: 1, optionLabel: 'Choose a Combat Tactic' },
			{
				level: 6,
				groups: ['combat-tactics', 'commanders-orders'],
				count: 1,
				optionLabel: null,
			},
			{
				level: 8,
				groups: ['combat-tactics', 'commanders-orders'],
				count: 1,
				optionLabel: null,
			},
		]);
	});

	it('offers the item an alternative grants outright, and marks it repeatable', async () => {
		const pools = await collectOptionPoolEntitlement(index, 'commander', 9, null);

		const merged = findPool(pools, 'combat-tactics');
		expect(merged?.candidateUuids).toContain(DIE);
		expect(merged?.repeatableUuids).toEqual([DIE]);
	});

	it('grants three picks from the Berserker Savage Arsenal pool at level 8', async () => {
		const pools = await collectOptionPoolEntitlement(index, 'berserker', 8, null);

		const pool = findPool(pools, 'savage-arsenal');
		expect(pool?.grantedCount).toBe(3);
		expect(pool?.slots.map((slot) => slot.count)).toEqual([1, 1, 1]);
	});

	it('grants nothing without a class', async () => {
		expect(await collectOptionPoolEntitlement(index, '', 10, null)).toEqual([]);
	});

	it('grants nothing below level 1', async () => {
		expect(await collectOptionPoolEntitlement(index, 'commander', 0, null)).toEqual([]);
	});

	it('grants nothing at a level before the class offers a pool', async () => {
		expect(await collectOptionPoolEntitlement(index, 'commander', 1, null)).toEqual([]);
	});

	it('counts a level that offers a choice between alternatives once', async () => {
		// The Commander's level 8 offers a Combat Ability OR a bigger Combat Die, which is one
		// pick whichever way it went.
		const atSeven = await collectOptionPoolEntitlement(index, 'commander', 7, null);
		const atEight = await collectOptionPoolEntitlement(index, 'commander', 8, null);

		expect(findPool(atEight, 'combat-tactics')?.grantedCount).toBe(
			(findPool(atSeven, 'combat-tactics')?.grantedCount ?? 0) + 1,
		);
	});

	it('narrows the pool to the groups named, and keeps each slot to the groups its level named', async () => {
		const pools = await collectOptionPoolEntitlement(
			index,
			'commander',
			9,
			new Set(['commanders-orders']),
		);

		expect(pools).toHaveLength(1);
		expect(pools[0].poolGroups).toEqual(['commanders-orders']);
		expect(pools[0].slots.map((slot) => [slot.level, slot.groups])).toEqual([
			[2, ['commanders-orders']],
			[6, ['combat-tactics', 'commanders-orders']],
			[8, ['combat-tactics', 'commanders-orders']],
		]);
	});

	it('grants a pool with a single candidate, which offers nothing to swap to', async () => {
		const pools = await collectOptionPoolEntitlement(
			indexWithOneMember('savage-arsenal'),
			'berserker',
			8,
			null,
		);

		const pool = findPool(pools, 'savage-arsenal');
		expect(pool?.candidateUuids).toHaveLength(1);
		expect(pool?.grantedCount).toBe(3);
	});
});

describe('collectOptionPoolEntitlement, a group that a rule replaces', () => {
	const ORDER_INSTEAD = new Map([
		['combat-tactics', { groups: ['commanders-orders'], label: "Choose a Commander's Order" }],
	]);

	it('offers the replacing group at each level whose option names the replaced group', async () => {
		const pools = await collectOptionPoolEntitlement(
			index,
			'commander',
			8,
			null,
			[],
			null,
			ORDER_INSTEAD,
		);

		const pool = findPool(pools, 'commanders-orders');
		expect(findPool(pools, 'combat-tactics')).toBeUndefined();
		expect(pool?.grantedCount).toBe(5);
		expect(pool?.slots).toEqual([
			{ level: 2, groups: ['commanders-orders'], count: 2, optionLabel: null },
			{
				level: 4,
				groups: ['commanders-orders'],
				count: 1,
				optionLabel: "Choose a Commander's Order",
			},
			{ level: 6, groups: ['commanders-orders'], count: 1, optionLabel: null },
			{ level: 8, groups: ['commanders-orders'], count: 1, optionLabel: null },
		]);
	});

	it('offers no member of the replaced group, and keeps what an alternative grants outright', async () => {
		const plain = await collectOptionPoolEntitlement(index, 'commander', 8, null);
		const replaced = await collectOptionPoolEntitlement(
			index,
			'commander',
			8,
			null,
			[],
			null,
			ORDER_INSTEAD,
		);

		const tactics = (findPool(plain, 'combat-tactics')?.candidateUuids ?? []).filter(
			(uuid) => !findPool(replaced, 'commanders-orders')?.candidateUuids.includes(uuid),
		);
		expect(tactics).toHaveLength(5);
		expect(findPool(replaced, 'commanders-orders')?.candidateUuids).toContain(DIE);
	});

	it('offers the replacing group at each level of a second replaced group', async () => {
		const pools = await collectOptionPoolEntitlement(
			index,
			'commander',
			14,
			null,
			[],
			null,
			new Map([
				...ORDER_INSTEAD,
				['weapon-mastery', { groups: ['commanders-orders'], label: "Choose a Commander's Order" }],
			]),
		);

		expect(findPool(pools, 'weapon-mastery')).toBeUndefined();
		const masterySlots = findPool(pools, 'commanders-orders')?.slots.filter(
			(slot) => slot.optionLabel === "Choose a Commander's Order" && slot.level !== 4,
		);
		expect(masterySlots?.map((slot) => [slot.level, slot.groups])).toEqual([
			[6, ['commanders-orders']],
			[10, ['commanders-orders']],
			[14, ['commanders-orders']],
		]);
	});

	describe('a level 10 hero who holds every member of the replacing group', () => {
		const BOTH = new Map([
			...ORDER_INSTEAD,
			['weapon-mastery', { groups: ['commanders-orders'], label: "Choose a Commander's Order" }],
		]);
		const ORDERS = [
			'face-me',
			'hold-the-line',
			'i-can-do-this-all-day',
			'move-it-move-it',
			'reposition',
		];
		const orderUuids = () => {
			const pool = [...(index.get('commander') ?? new Map()).values()]
				.flat()
				.filter((entry: { group: string }) => entry.group === 'commanders-orders')
				.map((entry: { uuid: string }) => entry.uuid);
			return [...new Set(pool)];
		};
		const held = (uuids: string[]): HeldFeature[] =>
			uuids.map((uuid, i) => ({ id: `held${i}`, compendiumSource: uuid }));

		it('flags nothing for the empty pick while a repeatable member is held', async () => {
			expect(orderUuids()).toHaveLength(ORDERS.length);
			const missing = await findMissingLevelSelections(
				index,
				'commander',
				10,
				held([...orderUuids(), DIE]),
				[],
				[],
				null,
				BOTH,
			);

			expect(missing).toEqual([]);
		});

		it('offers only the repeatable member while none is held', async () => {
			const missing = await findMissingLevelSelections(
				index,
				'commander',
				10,
				held(orderUuids()),
				[],
				[],
				null,
				BOTH,
			);

			expect(missing.map((gap) => [gap.missingCount, gap.candidateUuids])).toEqual([[1, [DIE]]]);
		});
	});

	it('shows a missing pick against the replacing group', async () => {
		const missing = await findMissingLevelSelections(
			index,
			'commander',
			4,
			[],
			[],
			[],
			null,
			ORDER_INSTEAD,
		);

		expect(missing.map((gap) => [gap.level, gap.poolGroups, gap.missingCount])).toEqual([
			[2, ['commanders-orders'], 3],
		]);
	});
});

describe('collectOptionPoolEntitlement, features that a class takes from a Feature Group', () => {
	const TRICKS = ['Item.trickA', 'Item.trickB'];

	/** Features with a group and no class, which the index keeps under their group. */
	const sharedIndex: ClassFeatureIndex = new Map([
		[
			'shared-tricks',
			new Map(
				[1, 2].map((level) => [
					level,
					TRICKS.map((uuid) => ({ uuid, group: 'shared-tricks', selectionCountByLevel: {} })),
				]),
			),
		],
	]);

	beforeAll(() => {
		vi.stubGlobal('fromUuid', async (uuid: string) => ({ uuid, name: uuid, system: {} }));
	});

	afterAll(() => {
		vi.unstubAllGlobals();
	});

	it('grants one pick at each level of a group that the class lists', async () => {
		const [pool] = await collectOptionPoolEntitlement(sharedIndex, 'warden', 2, null, [
			'shared-tricks',
		]);

		expect(pool.poolGroups).toEqual(['shared-tricks']);
		expect(pool.grantedCount).toBe(2);
		expect(pool.candidateUuids).toEqual(TRICKS);
	});

	it('grants nothing from a group that the class does not list', async () => {
		expect(await collectOptionPoolEntitlement(sharedIndex, 'warden', 2, null, [])).toEqual([]);
	});

	it('shows a missing pick from the group', async () => {
		const gaps = await findMissingLevelSelections(
			sharedIndex,
			'warden',
			1,
			[],
			[],
			['shared-tricks'],
		);

		expect(gaps).toMatchObject([
			{ level: 1, poolKey: 'shared-tricks', missingCount: 1, candidateUuids: TRICKS },
		]);
	});

	it('lets a rest swap a pick from the group', async () => {
		const held: HeldFeature = { id: 'held', compendiumSource: TRICKS[0] };
		const [pool] = await collectSwappableOptions(sharedIndex, 'warden', 1, [held], [], null, [
			'shared-tricks',
		]);

		expect(pool.candidateUuids).toEqual(TRICKS);
	});
});
