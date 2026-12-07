import { SYSTEM_ID } from '#system';
import { STATUS_EFFECT_IDS } from '../../config/registerConditionsConfig.js';
import { isHealthStateSyncAutomationEnabled } from '../../settings/automationSettings.js';
import {
	hasLastStandStatus,
	isActorAtOrBelowHalfHp,
	isActorDead,
} from '../../utils/actor/actorHealthState.js';
import {
	ACTOR_HP_PATHS,
	ACTOR_WOUNDS_PATHS,
	hasAnyActorChangeAt,
} from '../../utils/actor/actorHpChangePaths.js';
import {
	getActorHpMaxValue,
	getActorHpValue,
	getActorLastStandHp,
} from '../../utils/actor/actorResources.js';
import { PREPARED_MAX_HP_KEY } from '../../utils/actor/preparedMaxHpOption.js';
import { damageCardIdOf } from '../../utils/damage/damageCard.js';

let didRegisterCombatantHealthStateSync = false;

/** The write changed the prepared maximum HP, as the start or end of a Form does. */
const changesPreparedMaxHp = (options: unknown) =>
	(options as Record<string, Record<string, unknown> | undefined> | null)?.[SYSTEM_ID]?.[
		PREPARED_MAX_HP_KEY
	] === true;

type SoloMonsterLike = Actor.Implementation & {
	activateLastStandFeature?: (options: {
		visibilityMode?: string;
		hostCardId?: string | null;
	}) => Promise<unknown>;
};

/**
 * Per-actor sync mutex with a dirty-flag re-run pattern. Multiple `updateActor`
 * hook firings (rapid HP edits, cascading hp/effect updates) would otherwise
 * call `toggleStatusEffect` concurrently on the same actor, racing each other
 * to create or delete the same Active Effect — producing duplicate AEs and
 * "AE does not exist" errors when one toggle removes what another is about
 * to remove.
 *
 * While a sync is running for an actor, additional invocations mark the
 * existing run dirty and bail; the in-flight run loops once more so the
 * latest actor state is reflected without losing updates.
 */
const actorSyncState = new Map<
	string,
	{ running: boolean; dirty: boolean; damageCardId: string | null }
>();

/**
 * If an actor's HP just hit 0 without the lastStand status and the actor has
 * a `monsterFeature` item with `subtype: 'lastStand'` configured with a
 * positive `lastStandHp`, heal them up to that value, apply the status, and
 * fire the GM chat card. Returns true when handled — the resulting heal
 * triggers another hook firing which proceeds through normal status sync.
 */
async function tryEnterLastStand(
	actor: Actor.Implementation,
	damageCardId: string | null,
): Promise<boolean> {
	if (hasLastStandStatus(actor)) return false;

	const hpValue = getActorHpValue(actor);
	if (hpValue === null || hpValue > 0) return false;

	const lastStandHp = getActorLastStandHp(actor);
	if (lastStandHp === null) return false;

	const hpMax = getActorHpMaxValue(actor);
	const targetHp = hpMax !== null ? Math.min(lastStandHp, hpMax) : lastStandHp;

	try {
		await actor.update({
			'system.attributes.hp.value': targetHp,
		} as Actor.UpdateData);
	} catch {
		return false;
	}

	try {
		await actor.toggleStatusEffect(STATUS_EFFECT_IDS.lastStand, {
			active: true,
			overlay: false,
		});
	} catch {
		// Ignore — status may already be set or race conditions with concurrent toggles.
	}

	try {
		await actor.toggleStatusEffect(STATUS_EFFECT_IDS.dying, {
			active: true,
			overlay: false,
		});
	} catch {
		// Ignore — status may already be set or race conditions with concurrent toggles.
	}

	const soloMonster = actor as SoloMonsterLike;
	soloMonster
		.activateLastStandFeature?.({ visibilityMode: 'gmroll', hostCardId: damageCardId })
		.catch((error) => {
			console.warn('Nimble | Failed to post Last Stand chat card', error);
		});
	return true;
}

/** A hero is Dying at 0 HP until they regain HP or die. A monster's Dying comes from Last Stand. */
async function syncHeroDying(actor: Actor.Implementation): Promise<void> {
	if (actor.type !== 'character') return;

	const hpValue = getActorHpValue(actor);
	if (hpValue === null) return;

	const hasHpMax = (getActorHpMaxValue(actor) ?? 0) > 0;

	try {
		await actor.toggleStatusEffect(STATUS_EFFECT_IDS.dying, {
			active: hasHpMax && hpValue <= 0 && !isActorDead(actor),
			overlay: false,
		});
	} catch {
		// Ignore errors from concurrent status effect modifications
	}
}

async function runSyncOnce(
	actor: Actor.Implementation,
	damageCardId: string | null,
): Promise<void> {
	// May heal HP back up to lastStandHp and apply the lastStand status.
	// We still fall through to the bloodied check so it reflects the post-heal HP.
	await tryEnterLastStand(actor, damageCardId);

	// Bloodied is independent of Last Stand — both can coexist. Only the
	// bloodied and hero Dying syncs are gated by the health-state automation
	// toggle; Last Stand entry above is a hard monster mechanic, not bookkeeping.
	if (isHealthStateSyncAutomationEnabled()) {
		const isBloodied = isActorAtOrBelowHalfHp(actor);
		try {
			await actor.toggleStatusEffect(STATUS_EFFECT_IDS.bloodied, {
				active: isBloodied,
				overlay: false,
			});
		} catch {
			// Ignore errors from concurrent status effect modifications
		}

		await syncHeroDying(actor);
	}

	// Last Stand is one-way: entry is handled by tryEnterLastStand; never auto-cleared.
	// GMs can manually toggle it off via the token HUD if needed.
}

/**
 * `damageCardId`: the card whose Apply Damage changed the HP, where a phase line can go. Null for
 * an HP change with no card; left out when the HP did not change.
 */
async function syncActorHealthState(
	actor: Actor.Implementation,
	damageCardId?: string | null,
): Promise<void> {
	if (!game.user?.isGM) return;
	if (!actor.id) return;

	// Unlinked tokens share their base actor's id, but not its uuid.
	const key = actor.uuid ?? actor.id;
	const existing = actorSyncState.get(key);
	if (existing?.running) {
		existing.dirty = true;
		if (damageCardId !== undefined) existing.damageCardId = damageCardId;
		return;
	}

	const state = { running: true, dirty: false, damageCardId: damageCardId ?? null };
	actorSyncState.set(key, state);

	try {
		do {
			state.dirty = false;
			const cardId = state.damageCardId;
			state.damageCardId = null;
			await runSyncOnce(actor, cardId);
		} while (state.dirty);
	} finally {
		actorSyncState.delete(key);
	}
}

/**
 * Sync health state for a single combatant's actor. Used when a new combatant is created
 * to avoid affecting other unlinked tokens that share the same base actor ID.
 */
async function syncCombatantHealthState(combatant: Combatant.Implementation): Promise<void> {
	const actor = combatant.actor;
	if (!actor) return;

	await syncActorHealthState(actor);
}

export default function registerCombatantHealthStateSync() {
	if (didRegisterCombatantHealthStateSync) return;
	didRegisterCombatantHealthStateSync = true;

	Hooks.on(
		'updateActor',
		(actor: Actor.Implementation, changes: Record<string, unknown>, options: unknown) => {
			const hpPaths = [ACTOR_HP_PATHS.value, ACTOR_HP_PATHS.max];
			if (hasAnyActorChangeAt(changes, hpPaths) || changesPreparedMaxHp(options)) {
				void syncActorHealthState(actor, damageCardIdOf(options));
				return;
			}

			// Wounds at their max kill a hero at 0 HP with no HP change.
			const woundPaths = [ACTOR_WOUNDS_PATHS.value, ACTOR_WOUNDS_PATHS.bonus];
			if (actor.type === 'character' && hasAnyActorChangeAt(changes, woundPaths)) {
				void syncActorHealthState(actor);
			}
		},
	);

	Hooks.on('createCombatant', (combatant: Combatant.Implementation) => {
		// Use the combatant's actor directly to avoid cross-contamination
		// between unlinked tokens sharing the same base actor ID
		void syncCombatantHealthState(combatant);
	});
}
