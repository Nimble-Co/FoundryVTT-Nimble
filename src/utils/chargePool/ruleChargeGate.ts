import { SYSTEM_ID } from '#system';
import { askActiveGm } from '#utils/askActiveGm.js';
import { isResourceSpendingAutomationEnabled } from '../../settings/automationSettings.js';
import { adjustPool } from './chargePoolRecover.js';
import {
	buildEffectiveChargePoolMap,
	findChargePoolByIdentifier,
	isCharacterActor,
} from './helpers.js';
import { isUnlimitedOutsideCombat } from './turnLimit.js';

function findPool(actor: Actor | null | undefined, identifier: string) {
	if (!isCharacterActor(actor)) return null;
	return findChargePoolByIdentifier(buildEffectiveChargePoolMap(actor), identifier);
}

/**
 * Whether a rule limited by a charge pool may fire. An empty identifier means
 * unlimited. Pools exist on character actors only, so any other actor fails.
 * With resource spending automation off the pool is not a limit.
 */
export function hasRuleCharge(
	actor: Actor | null | undefined,
	identifier: string,
	amount = 1,
): boolean {
	const id = identifier.trim();
	if (!id || !isResourceSpendingAutomationEnabled()) return true;
	return (findPool(actor, id)?.pool.current ?? 0) >= amount;
}

const SPEND_QUERY = `${SYSTEM_ID}.spendRuleCharge`;

interface SpendQuery {
	actorUuid: string;
	identifier: string;
	amount: number;
}

/**
 * Spends charges for a rule that fired. No-op when `hasRuleCharge` would not
 * limit it. Resolves false when the pool is missing or holds too few charges.
 * A user who does not own the actor asks the active GM to spend.
 */
export async function spendRuleCharge(
	actor: Actor | null | undefined,
	identifier: string,
	amount = 1,
): Promise<boolean> {
	const id = identifier.trim();
	if (!id || !isResourceSpendingAutomationEnabled()) return true;
	const entry = findPool(actor, id);
	if (!entry || entry.pool.current < amount) return false;
	if (isUnlimitedOutsideCombat(actor, entry.pool.recoveries)) return true;
	if (actor && actor.isOwner === false) {
		if (!actor.uuid) return false;
		const data: SpendQuery = { actorUuid: actor.uuid, identifier: id, amount };
		return (await askActiveGm(SPEND_QUERY, data)) === true;
	}
	return adjustPool(actor, entry.key, 'set', entry.pool.current - amount);
}

export function registerSpendRuleChargeQuery(): void {
	Hooks.once('init', () => {
		const queries = CONFIG.queries as unknown as Record<string, (data: never) => Promise<unknown>>;
		queries[SPEND_QUERY] = async (data: SpendQuery) => {
			const actor = (await fromUuid(data.actorUuid as never)) as Actor | null;
			if (!actor?.isOwner) return false;
			return spendRuleCharge(actor, data.identifier, Math.floor(data.amount));
		};
	});
}

/** Gives back charges a rule spent, capped at the pool's maximum. */
export async function refundRuleCharge(
	actor: Actor | null | undefined,
	identifier: string,
	amount: number,
): Promise<boolean> {
	const id = identifier.trim();
	if (!id || amount < 1) return false;
	const entry = findPool(actor, id);
	if (!entry) return false;
	if (isUnlimitedOutsideCombat(actor, entry.pool.recoveries)) return true;
	return adjustPool(actor, entry.key, 'add', amount);
}

/**
 * Spends 1 charge, then runs `run`. The charge comes back when `run` resolves false or throws. Null,
 * with nothing run, when the pool has no charge left.
 */
export async function useRuleCharge(
	actor: Actor | null | undefined,
	identifier: string,
	run: () => Promise<boolean>,
): Promise<boolean | null> {
	const id = identifier.trim();
	if (!id || !isResourceSpendingAutomationEnabled()) return run();
	if (!(await spendRuleCharge(actor, id))) return null;
	let used = false;
	try {
		used = await run();
		return used;
	} finally {
		if (!used) await refundRuleCharge(actor, id, 1);
	}
}

/** Charges left in a rule's pool, or null when the rule names no pool that exists. */
export function ruleChargesLeft(
	actor: Actor | null | undefined,
	identifier: string,
): number | null {
	const id = identifier.trim();
	if (!id) return null;
	return findPool(actor, id)?.pool.current ?? null;
}

/**
 * The key, label and charges of a rule's pool, and whether the sheet hides it. Null when the
 * actor has no pool of that identifier.
 */
export function rulePoolState(
	actor: Actor | null | undefined,
	identifier: string,
): { key: string; label: string; current: number; hidden: boolean } | null {
	const id = identifier.trim();
	const entry = id ? findPool(actor, id) : null;
	if (!entry) return null;
	const { pool } = entry;
	return { key: entry.key, label: pool.label || id, current: pool.current, hidden: pool.hidden };
}

const pending = new WeakMap<object, Map<string, Promise<void>>>();

/**
 * Runs `post` while the rule may fire, and spends one charge when it returns a
 * card. The pool value changes only when the server answers the spend, so
 * calls for one actor and pool run one after another: a call that starts while
 * an earlier one is still posting waits, then sees that spend.
 */
export function withRuleCharge(
	actor: Actor | null | undefined,
	identifier: string,
	post: () => Promise<unknown>,
): Promise<void> {
	const id = identifier.trim();
	if (!id || !isResourceSpendingAutomationEnabled() || !actor) {
		return (async () => {
			if (!hasRuleCharge(actor, id)) return;
			await post();
		})();
	}

	let chains = pending.get(actor);
	if (!chains) {
		chains = new Map();
		pending.set(actor, chains);
	}
	const run = (chains.get(id) ?? Promise.resolve()).then(async () => {
		if (!hasRuleCharge(actor, id)) return;
		const card = await post();
		if (card) await spendRuleCharge(actor, id);
	});
	const settled = run.catch(() => undefined);
	chains.set(id, settled);
	void settled.then(() => {
		if (chains.get(id) === settled) chains.delete(id);
	});
	return run;
}
