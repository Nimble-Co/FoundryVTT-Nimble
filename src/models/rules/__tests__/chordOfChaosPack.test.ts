import { describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import {
	consumeOnResolvedItemUse,
	validateItemChargeConsumption,
} from '#utils/chargePool/chargePoolConsume.js';
import {
	applyRecoveryTriggersToPools,
	buildEffectiveChargePoolMap,
} from '#utils/chargePool/helpers.js';
import type { CharacterActorLike, ChargePoolMap } from '#utils/chargePool/types.js';
import {
	allSteps,
	expectAtRoot,
	type Json,
	readItem,
} from '../../../../tests/fixtures/packContent.js';

const item = readItem(
	'packs/classFeatures/core/songweaver/songweaver-subclasses/herald-of-snark/chord-of-chaos.json',
);

/** A Herald of Snark who owns the shipped Chord of Chaos, with its pools kept in item flags. */
function heraldWithChord() {
	const rules = (item.system.rules as Json[]).map((rule) => ({ ...rule }));
	const owned: Json = {
		id: item._id,
		name: item.name,
		flags: {},
		rules: new Map(rules.map((rule, index) => [String(index), rule])),
		update: vi.fn(async (changes: Record<string, unknown>) => {
			const pools = changes[`flags.${SYSTEM_ID}.chargePools`];
			if (pools) owned.flags = { [SYSTEM_ID]: { chargePools: pools } };
		}),
	};
	const actor = {
		type: 'character',
		system: { levelUpHistory: [] },
		items: { contents: [owned], get: () => owned },
		rules,
		flags: {},
		getDomain: () => new Set<string>(),
		getRollData: () => ({}),
		update: vi.fn(async () => undefined),
	} as unknown as CharacterActorLike;
	owned.actor = actor;
	return { actor, owned: owned as unknown as Item };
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

	it('has one use, and a use spends it, so a second use in the encounter is refused', async () => {
		const { actor, owned } = heraldWithChord();
		expect(usesOf(buildEffectiveChargePoolMap(actor))).toBe(1);

		expect(await consumeOnResolvedItemUse(owned)).toMatchObject({ ok: true });
		expect(usesOf(buildEffectiveChargePoolMap(actor))).toBe(0);

		expect(validateItemChargeConsumption(owned)).toMatchObject({
			ok: false,
			failure: { code: 'insufficientCharges', required: 1, available: 0 },
		});
	});

	it('gets the spent use back when the encounter ends', async () => {
		const { actor, owned } = heraldWithChord();
		await consumeOnResolvedItemUse(owned);

		expect(
			usesOf(
				applyRecoveryTriggersToPools(actor, buildEffectiveChargePoolMap(actor), ['encounterEnd']),
			),
		).toBe(1);
	});

	it('does not get the spent use back when an encounter starts', async () => {
		const { actor, owned } = heraldWithChord();
		await consumeOnResolvedItemUse(owned);

		expect(
			usesOf(
				applyRecoveryTriggersToPools(actor, buildEffectiveChargePoolMap(actor), ['encounterStart']),
			),
		).toBe(0);
	});

	it('moves each target up to 3 spaces in any direction, as Forced Movement', () => {
		const moves = allSteps(item).filter((node) => node.type === 'move');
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
