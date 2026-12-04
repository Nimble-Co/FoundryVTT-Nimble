import { NEVER_ENDED } from './endConditions.js';

interface HoldingRule {
	id?: string;
	type?: string;
	conditions?: readonly string[];
	alsoWhenHeld?: boolean;
	isOnActor?: boolean;
	parentDocument?: unknown;
	test?: () => boolean;
}

interface HeldConditionData {
	heldConditions?: ReadonlySet<string>;
}

interface ConditionHolder {
	statuses?: ReadonlySet<string>;
	system?: unknown;
}

interface TriggerConfig {
	conditionTriggerRelationships?: Record<string, { triggeredBy: readonly string[] }>;
	conditionRules?: Record<string, readonly { id?: string }[]>;
}

const config = () => (CONFIG.NIMBLE ?? {}) as unknown as TriggerConfig;

/**
 * The conditions that Condition Immunity rules with "Also when you already have it" hold:
 * they can stay on the creature and do nothing. The states the system sets are never held.
 */
function conditionsHeldByRules(rules: Iterable<HoldingRule>): Set<string> {
	const held = new Set<string>();
	for (const rule of rules) {
		if (rule.type !== 'conditionImmunity' || !rule.alsoWhenHeld || !rule.isOnActor) continue;
		if (rule.test && !rule.test()) continue;
		for (const condition of rule.conditions ?? []) {
			if (!NEVER_ENDED.has(condition)) held.add(condition);
		}
	}
	return held;
}

/**
 * The creature's conditions that do nothing now: each held one, and a condition that only
 * held conditions set, such as Hampered from a held Grappled.
 */
function heldStatuses(
	statuses: ReadonlySet<string>,
	heldByRules: ReadonlySet<string>,
): Set<string> {
	const held = new Set([...statuses].filter((status) => heldByRules.has(status)));
	if (!held.size) return held;
	for (const [condition, relation] of Object.entries(
		config().conditionTriggerRelationships ?? {},
	)) {
		if (!statuses.has(condition) || held.has(condition)) continue;
		const setBy = relation.triggeredBy.filter((trigger) => statuses.has(trigger));
		if (setBy.length && setBy.every((trigger) => held.has(trigger))) held.add(condition);
	}
	return held;
}

/** A rule that a held condition's own effect gives, such as the damage of Swallowed. */
function isHeldConditionRule(rule: HoldingRule, held: ReadonlySet<string>): boolean {
	const statuses = (rule.parentDocument as { statuses?: ReadonlySet<string> } | null | undefined)
		?.statuses;
	if (!statuses || !rule.id) return false;
	const rules = config().conditionRules ?? {};
	return [...statuses].some(
		(status) => held.has(status) && (rules[status] ?? []).some((own) => own.id === rule.id),
	);
}

function isHeldCondition(
	creature: ConditionHolder | null | undefined,
	conditionId: string,
): boolean {
	return (
		(creature?.system as HeldConditionData | undefined)?.heldConditions?.has(conditionId) ?? false
	);
}

/** The creature has the condition, and it is not held. */
function hasWorkingCondition(
	creature: ConditionHolder | null | undefined,
	conditionId: string,
): boolean {
	return !!creature?.statuses?.has(conditionId) && !isHeldCondition(creature, conditionId);
}

interface StatusToken {
	document?: { hasStatusEffect?: (statusId: string) => boolean };
	_onApplyStatusEffect?: (statusId: string, active: boolean) => void;
}

/**
 * Foundry acts on Blinded and Invisible by itself (vision, detection, the invisible look).
 * When one of them starts or stops being held, the creature's tokens apply it again.
 * Returns the held ones, for the next prepare; the first prepare refreshes nothing.
 */
function refreshHeldTokenStatuses(
	actor: { getActiveTokens?: () => unknown[] },
	held: ReadonlySet<string>,
	before: string | undefined,
): string {
	const special = [
		CONFIG.specialStatusEffects?.BLIND,
		CONFIG.specialStatusEffects?.INVISIBLE,
	].filter((id): id is string => !!id);
	const now = special.filter((id) => held.has(id));
	const key = now.join(',');
	if (before === undefined || before === key) return key;
	const was = new Set(before ? before.split(',') : []);
	const changed = special.filter((id) => was.has(id) !== held.has(id));
	queueMicrotask(() => {
		for (const token of (actor.getActiveTokens?.() ?? []) as StatusToken[]) {
			for (const id of changed) {
				token._onApplyStatusEffect?.(id, token.document?.hasStatusEffect?.(id) ?? false);
			}
		}
	});
	return key;
}

export {
	conditionsHeldByRules,
	hasWorkingCondition,
	heldStatuses,
	isHeldCondition,
	isHeldConditionRule,
	refreshHeldTokenStatuses,
};
