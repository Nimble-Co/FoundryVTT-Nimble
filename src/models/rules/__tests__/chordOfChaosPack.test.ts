import { describe, expect, it } from 'vitest';
import { fixedChargeCostsOf } from '#utils/chargePool/fixedChargeCosts.js';
import {
	applyRecoveryTriggersToPools,
	buildEffectiveChargePoolMap,
} from '#utils/chargePool/helpers.js';
import type { CharacterActorLike, ChargePoolMap } from '#utils/chargePool/types.js';
import {
	expectAtRoot,
	type Json,
	readItem,
	rootSteps,
} from '../../../../tests/fixtures/packContent.js';

const item = readItem(
	'packs/classFeatures/core/songweaver/songweaver-subclasses/herald-of-snark/chord-of-chaos.json',
);

function heraldWithChord() {
	const rules = (item.system.rules as Json[]).map((rule) => ({ ...rule, appliesTo: () => true }));
	const owned = {
		id: item._id,
		name: item.name,
		flags: {},
		rules: new Map(rules.map((rule, index) => [String(index), rule])),
	};
	const actor = {
		type: 'character',
		system: { levelUpHistory: [] },
		items: { contents: [owned], get: () => owned },
		rules,
		flags: {},
		getDomain: () => new Set<string>(),
		getRollData: () => ({}),
	} as unknown as CharacterActorLike;
	return { actor, owned };
}

const usesOf = (pools: ChargePoolMap): number =>
	Object.values(pools).find((pool) => pool.identifier === 'chord-of-chaos-use')?.current ?? -1;

describe('Chord of Chaos', () => {
	it('is an action', () => {
		expect(item.system.activation.cost).toMatchObject({
			type: 'action',
			quantity: 1,
			isReaction: false,
		});
	});

	it('spends its one use when it is used', () => {
		const { actor, owned } = heraldWithChord();
		expect(fixedChargeCostsOf(actor, owned)).toEqual([
			expect.objectContaining({ label: 'Chord of Chaos use', amount: 1, current: 1 }),
		]);
	});

	it('gets the use back when the encounter ends, and not when it starts', () => {
		const { actor } = heraldWithChord();
		const pools = buildEffectiveChargePoolMap(actor);
		const pool = Object.values(pools).find((entry) => entry.identifier === 'chord-of-chaos-use');
		expect(pool?.max).toBe(1);
		if (pool) pool.current = 0;

		expect(usesOf(applyRecoveryTriggersToPools(actor, pools, ['encounterStart']))).toBe(0);
		expect(usesOf(applyRecoveryTriggersToPools(actor, pools, ['encounterEnd']))).toBe(1);
	});

	it('moves each target up to 3 spaces in any direction, as Forced Movement', () => {
		const moves = rootSteps(item).filter((node) => node.type === 'move');
		expect(moves).toHaveLength(1);
		const move = moves[0] as Json;
		expect(move).toEqual(
			expect.objectContaining({
				kind: 'forced',
				recipient: 'targets',
				distance: '3',
				distanceBySize: {},
				upTo: true,
				direction: 'any',
				ignoreDifficultTerrain: true,
			}),
		);
		expectAtRoot(item, move);
	});
});
