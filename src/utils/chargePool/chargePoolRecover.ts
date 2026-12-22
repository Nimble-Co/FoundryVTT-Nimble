import { SYSTEM_ID } from '#system';
import { combatFlagHolders } from '#utils/combat/combatFlagHolders.js';
import { combatsHolding } from '#utils/combat/combatsHolding.js';
import { isResourceRecoveryAutomationEnabled } from '../../settings/automationSettings.js';
import { emitForCharacter } from './chargePoolHooks.js';
import {
	applyRecoveryTriggersToPools,
	areChargePoolMapsEqual,
	buildEffectiveChargePoolMap,
	clampCurrentToMax,
	getChargePoolMapFromActor,
	isCharacterActor,
	persistChargePoolMap,
	toFiniteNonNegativeInteger,
} from './helpers.js';
import { refillsEachTurn, withTurnPoolsFull } from './turnLimit.js';
import type {
	CharacterActorLike,
	ChargePoolMap,
	ChargeRecoveryGiven,
	ChargeRecoveryTrigger,
	ChargeRestType,
	ManualAdjustMode,
	RecoveryUse,
} from './types.js';

/**
 * Shared eligibility gate for the automatic recovery entry points: recovery
 * triggers only apply to character actors and only while resource-recovery
 * automation is enabled. Manual adjustments (adjustPool) are not automation
 * and stay ungated.
 */
function isEligibleForAutomaticRecovery(
	actor: Actor | null | undefined,
): actor is CharacterActorLike {
	return isCharacterActor(actor) && isResourceRecoveryAutomationEnabled();
}

async function applyRestRecovery(
	actor: Actor | null | undefined,
	restType: ChargeRestType,
): Promise<void> {
	if (!isEligibleForAutomaticRecovery(actor)) return;
	const trigger: 'safeRest' | 'fieldRest' = restType === 'safe' ? 'safeRest' : 'fieldRest';

	const currentPools = buildEffectiveChargePoolMap(actor);
	const nextPools = applyRecoveryTriggersToPools(actor, currentPools, [trigger]);
	if (areChargePoolMapsEqual(currentPools, nextPools)) return;

	await persistChargePoolMap(actor, nextPools);

	const recoveryEntries: Array<{
		poolId: string;
		poolLabel: string;
		previousValue: number;
		newValue: number;
		recoveredAmount: number;
	}> = [];

	for (const [poolId, nextPool] of Object.entries(nextPools)) {
		const prePool = currentPools[poolId];
		if (!prePool || prePool.current === nextPool.current) continue;
		recoveryEntries.push({
			poolId,
			poolLabel: nextPool.label,
			previousValue: prePool.current,
			newValue: nextPool.current,
			recoveredAmount: nextPool.current - prePool.current,
		});
	}

	if (recoveryEntries.length > 0) {
		emitForCharacter(actor, 'recovered', {
			actor: actor as CharacterActorLike,
			trigger,
			recovery: recoveryEntries,
		});

		for (const entry of recoveryEntries) {
			emitForCharacter(actor, 'changed', {
				actor: actor as CharacterActorLike,
				poolId: entry.poolId,
				poolLabel: entry.poolLabel,
				previousValue: entry.previousValue,
				newValue: entry.newValue,
				maxValue: nextPools[entry.poolId]?.max ?? entry.newValue,
				reason: 'recovery',
				trigger,
			});
		}
	}
}

/** The pools with their temporary uses gone, as at the end of an encounter. */
function withoutTemporaryUses(pools: ChargePoolMap): ChargePoolMap {
	const next = foundry.utils.deepClone(pools) as ChargePoolMap;
	for (const pool of Object.values(next)) {
		if (!pool.temporary) continue;
		pool.current = Math.max(0, pool.current - pool.temporary);
		pool.temporary = 0;
	}
	return next;
}

/** The combat whose refill gave a hero temporary uses. */
const TEMPORARY_USES_COMBAT_FLAG = 'temporaryUsesCombat';

function combatOf(actor: CharacterActorLike): string | null {
	return combatsHolding(actor)[0]?.id ?? null;
}

/** A refill gave temporary uses: the hero remembers its combat, so they end with it. */
async function rememberTemporaryUsesCombat(
	actor: CharacterActorLike,
	before: ChargePoolMap,
	after: ChargePoolMap,
): Promise<void> {
	const gained = Object.entries(after).some(
		([poolId, pool]) => (pool.temporary ?? 0) > (before[poolId]?.temporary ?? 0),
	);
	if (!gained) return;
	const combatId = combatOf(actor);
	if (!combatId || actor.getFlag?.(SYSTEM_ID, TEMPORARY_USES_COMBAT_FLAG) === combatId) return;
	await actor.update(
		{ [`flags.${SYSTEM_ID}.${TEMPORARY_USES_COMBAT_FLAG}`]: combatId },
		{ [SYSTEM_ID]: { skipChargePoolSync: true } },
	);
}

/**
 * A hero who left the tracker loses the temporary uses this combat gave. A hero still
 * in the tracker loses them with the other encounter end refills.
 */
async function endTemporaryUsesOfLeavers(combat: Combat): Promise<void> {
	if (!combat.id) return;
	const fighting = new Set(combat.combatants.contents.map((combatant) => combatant.actor?.uuid));
	const leavers = combatFlagHolders(TEMPORARY_USES_COMBAT_FLAG, combat.id) as Actor[];
	await Promise.all(
		leavers.map(async (actor) => {
			if (fighting.has(actor.uuid) || !isEligibleForAutomaticRecovery(actor)) return;
			const currentPools = buildEffectiveChargePoolMap(actor);
			const nextPools = withoutTemporaryUses(currentPools);
			if (!areChargePoolMapsEqual(currentPools, nextPools))
				await persistChargePoolMap(actor, nextPools);
		}),
	);
}

async function applyEncounterRecovery(
	actor: Actor | null | undefined,
	encounterTrigger: 'encounterStart' | 'encounterEnd',
): Promise<void> {
	if (!isEligibleForAutomaticRecovery(actor)) return;

	const currentPools = buildEffectiveChargePoolMap(actor);
	const nextPools = applyRecoveryTriggersToPools(
		actor,
		encounterTrigger === 'encounterEnd' ? withoutTemporaryUses(currentPools) : currentPools,
		[encounterTrigger],
	);
	if (areChargePoolMapsEqual(currentPools, nextPools)) return;

	await persistChargePoolMap(actor, nextPools);
	await rememberTemporaryUsesCombat(actor, currentPools, nextPools);

	const recoveryEntries: Array<{
		poolId: string;
		poolLabel: string;
		previousValue: number;
		newValue: number;
		recoveredAmount: number;
	}> = [];

	for (const [poolId, nextPool] of Object.entries(nextPools)) {
		const prePool = currentPools[poolId];
		if (!prePool || prePool.current === nextPool.current) continue;
		recoveryEntries.push({
			poolId,
			poolLabel: nextPool.label,
			previousValue: prePool.current,
			newValue: nextPool.current,
			recoveredAmount: nextPool.current - prePool.current,
		});
	}

	if (recoveryEntries.length > 0) {
		emitForCharacter(actor, 'recovered', {
			actor: actor as CharacterActorLike,
			trigger: encounterTrigger,
			recovery: recoveryEntries,
		});

		for (const entry of recoveryEntries) {
			emitForCharacter(actor, 'changed', {
				actor: actor as CharacterActorLike,
				poolId: entry.poolId,
				poolLabel: entry.poolLabel,
				previousValue: entry.previousValue,
				newValue: entry.newValue,
				maxValue: nextPools[entry.poolId]?.max ?? entry.newValue,
				reason: 'recovery',
				trigger: encounterTrigger,
			});
		}
	}
}

/** A hero who comes into combat has its 1/turn and 1/round uses, also one spent out of combat. */
async function refillTurnPools(actor: Actor | null | undefined): Promise<void> {
	if (!isEligibleForAutomaticRecovery(actor)) return;
	const spent = Object.values(getChargePoolMapFromActor(actor)).some(
		(pool) => refillsEachTurn(pool.recoveries) && pool.current < pool.max,
	);
	if (spent)
		await persistChargePoolMap(actor, withTurnPoolsFull(buildEffectiveChargePoolMap(actor)));
}

async function adjustPool(
	actor: Actor | null | undefined,
	poolId: string,
	mode: ManualAdjustMode,
	value: number,
): Promise<boolean> {
	if (!isCharacterActor(actor)) return false;
	if (typeof poolId !== 'string' || poolId.length < 1) return false;

	const currentPools = buildEffectiveChargePoolMap(actor);
	const pool = currentPools[poolId];
	if (!pool) return false;

	const previousValue = pool.current;
	const normalizedValue = toFiniteNonNegativeInteger(value);
	if (mode === 'refresh') {
		pool.current = pool.max;
	} else if (mode === 'set') {
		pool.current = clampCurrentToMax(normalizedValue, pool.max);
	} else {
		pool.current = clampCurrentToMax(pool.current + normalizedValue, pool.max);
	}

	const newValue = pool.current;
	await persistChargePoolMap(actor, currentPools);

	emitForCharacter(actor, 'recovered', {
		actor: actor as CharacterActorLike,
		trigger: 'manual',
		recovery: [
			{
				poolId,
				poolLabel: pool.label,
				previousValue,
				newValue,
				recoveredAmount: newValue - previousValue,
			},
		],
	});

	emitForCharacter(actor, 'changed', {
		actor: actor as CharacterActorLike,
		poolId,
		poolLabel: pool.label,
		previousValue,
		newValue,
		maxValue: pool.max,
		reason: 'adjust',
		trigger: 'manual',
	});

	return true;
}

async function applyRecoveryToActorIfEligible(
	actor: Actor | null | undefined,
	trigger: ChargeRecoveryTrigger,
	_killTargetActor?: Actor.Implementation,
	use?: RecoveryUse,
	given?: ChargeRecoveryGiven,
): Promise<void> {
	if (!isEligibleForAutomaticRecovery(actor)) return;

	const currentPools = buildEffectiveChargePoolMap(actor);
	const nextPools = applyRecoveryTriggersToPools(actor, currentPools, [trigger], given, use);
	if (areChargePoolMapsEqual(currentPools, nextPools)) return;

	await persistChargePoolMap(actor, nextPools);
	await rememberTemporaryUsesCombat(actor, currentPools, nextPools);

	const recoveryEntries: Array<{
		poolId: string;
		poolLabel: string;
		previousValue: number;
		newValue: number;
		recoveredAmount: number;
	}> = [];

	for (const [poolId, nextPool] of Object.entries(nextPools)) {
		const prePool = currentPools[poolId];
		if (!prePool || prePool.current === nextPool.current) continue;
		recoveryEntries.push({
			poolId,
			poolLabel: nextPool.label,
			previousValue: prePool.current,
			newValue: nextPool.current,
			recoveredAmount: nextPool.current - prePool.current,
		});
	}

	if (recoveryEntries.length > 0) {
		emitForCharacter(actor, 'recovered', {
			actor: actor as CharacterActorLike,
			trigger,
			recovery: recoveryEntries,
		});

		for (const entry of recoveryEntries) {
			emitForCharacter(actor, 'changed', {
				actor: actor as CharacterActorLike,
				poolId: entry.poolId,
				poolLabel: entry.poolLabel,
				previousValue: entry.previousValue,
				newValue: entry.newValue,
				maxValue: nextPools[entry.poolId]?.max ?? entry.newValue,
				reason: 'recovery',
				trigger,
			});
		}
	}
}

export {
	applyRestRecovery,
	applyEncounterRecovery,
	adjustPool,
	applyRecoveryToActorIfEligible,
	endTemporaryUsesOfLeavers,
	refillTurnPools,
	TEMPORARY_USES_COMBAT_FLAG,
};
