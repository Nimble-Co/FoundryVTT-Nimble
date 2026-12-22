import { ChargePoolRuleConfig } from '#utils/chargePool/chargePoolRuleConfig.js';
import { isUnlimitedOutsideCombat } from './turnLimit.js';
import type { ChargeConsumptionDetail } from './types.js';

/** For each actor, the charges that each open use has paid, by pool key. */
const heldSpends = new WeakMap<object, Array<Map<string, number>>>();

/**
 * Until the returned release runs, the pool tags of the actor read these charges as not yet spent.
 * The release reads the pools again.
 */
function holdTagsBeforeSpend(
	actor: { reset?(): void } | null | undefined,
	spent: readonly ChargeConsumptionDetail[],
): () => void {
	const held = new Map<string, number>();
	for (const { poolId, change } of spent) {
		if (poolId && change < 0) held.set(poolId, (held.get(poolId) ?? 0) - change);
	}
	if (!actor || held.size < 1) return () => {};

	const holds = heldSpends.get(actor) ?? [];
	heldSpends.set(actor, [...holds, held]);
	actor.reset?.();
	let released = false;
	return () => {
		if (released) return;
		released = true;
		const rest = (heldSpends.get(actor) ?? []).filter((each) => each !== held);
		if (rest.length > 0) heldSpends.set(actor, rest);
		else heldSpends.delete(actor);
		actor.reset?.();
	};
}

function heldCharges(actor: object, poolKey: string): number {
	let total = 0;
	for (const held of heldSpends.get(actor) ?? []) total += held.get(poolKey) ?? 0;
	return total;
}

/**
 * Read chargePool state directly from flag storage and emit domain tags.
 * Called from actor._populateDerivedTags() (which runs before rule hooks),
 * so predicates evaluated by rule.test() can see these tags.
 *
 * Tags emitted per pool identifier <id>:
 *   - self:no<Id>Charges     when the pool is empty (identifier with its
 *                            first character upper-cased)
 *   - self:<id>ChargesMax    when current === max
 *   - self:<id>ChargePool:N  where N is the current count
 *
 * Timing note, deliberate and load-bearing: a use pays its fixed charge cost
 * before its card, but until the card is out the tags still read the pools as
 * they were before that payment (see `holdTagsBeforeSpend`). That is what lets a
 * rider predicated on "the pool still has a charge" fire on the very use that
 * empties the pool, which is how a once-per-encounter rider is expressed. Do not
 * "fix" this by reading live post-spend state.
 */
function populateChargePoolTags(
	flagSource: {
		uuid?: string | null;
		flags?: unknown;
		items?: { contents: Array<{ flags?: unknown }> };
	},
	tags: Set<string>,
): void {
	const held = (poolKey: string) => heldCharges(flagSource, poolKey);
	const unlimited = (recoveries: unknown) => isUnlimitedOutsideCombat(flagSource, recoveries);
	emitFromFlagBag(flagSource.flags, tags, held, unlimited);

	const items = flagSource.items?.contents;
	if (!items) return;

	for (const item of items) {
		emitFromFlagBag(item.flags, tags, held, unlimited);
	}
}

function emitFromFlagBag(
	flags: unknown,
	tags: Set<string>,
	held: (poolKey: string) => number,
	unlimited: (recoveries: unknown) => boolean,
): void {
	if (!flags || typeof flags !== 'object') return;
	const systemFlags = (flags as Record<string, unknown>)[ChargePoolRuleConfig.flagScope];
	if (!systemFlags || typeof systemFlags !== 'object' || Array.isArray(systemFlags)) return;

	const chargePools = (systemFlags as Record<string, unknown>)[ChargePoolRuleConfig.flagKey];
	if (!chargePools || typeof chargePools !== 'object' || Array.isArray(chargePools)) return;

	for (const [poolId, value] of Object.entries(chargePools as Record<string, unknown>)) {
		if (!value || typeof value !== 'object') continue;
		const pool = value as {
			identifier?: unknown;
			current?: unknown;
			max?: unknown;
			recoveries?: unknown;
		};

		// Actor-scoped pools are stored under an `actor:<identifier>` key; item-scoped
		// pools are stored under the bare identifier. Both carry the bare identifier in
		// the state itself, so the prefix strip only matters for the key fallback.
		const rawIdentifier = typeof pool.identifier === 'string' ? pool.identifier : poolId;
		const identifier = rawIdentifier.replace(/^actor:/, '').trim();
		if (identifier.length < 1) continue;

		const stored = unlimited(pool.recoveries) ? pool.max : pool.current;
		const rawCurrent = typeof stored === 'number' ? stored : Number(stored);
		if (!Number.isFinite(rawCurrent)) continue;
		const current = Math.max(0, Math.floor(rawCurrent)) + held(poolId);
		const max = typeof pool.max === 'number' ? pool.max : Number(pool.max);

		tags.add(`self:${identifier}ChargePool:${current}`);

		if (current === 0) {
			tags.add(`self:no${capitalize(identifier)}Charges`);
		} else {
			tags.add(`self:pool:${identifier}`);
		}

		if (Number.isFinite(max) && current >= max && max > 0) {
			tags.add(`self:${identifier}ChargesMax`);
		}
	}
}

function capitalize(value: string): string {
	if (value.length < 1) return value;
	return value[0].toUpperCase() + value.slice(1);
}

export { holdTagsBeforeSpend, populateChargePoolTags };
