import { NEVER_ENDED } from './endConditions.js';

interface ImmunityRuleLike {
	id?: string;
	type?: string;
	conditions?: readonly string[];
	alsoWhenOn?: boolean;
	isOnActor?: boolean;
	parentDocument?: unknown;
	test?: () => boolean;
}

interface DormantConditionData {
	dormantConditions?: ReadonlySet<string>;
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
 * The conditions that Condition Immunity rules with "Also when you already have it" make dormant:
 * they can stay on the creature and do nothing. The states the system sets never become dormant.
 */
function conditionsMadeDormant(rules: Iterable<ImmunityRuleLike>): Set<string> {
	const dormant = new Set<string>();
	for (const rule of rules) {
		if (rule.type !== 'conditionImmunity' || !rule.alsoWhenOn || !rule.isOnActor) continue;
		if (rule.test && !rule.test()) continue;
		for (const condition of rule.conditions ?? []) {
			if (!NEVER_ENDED.has(condition)) dormant.add(condition);
		}
	}
	return dormant;
}

/**
 * The creature's conditions that do nothing now: each dormant one, and a condition that only
 * dormant conditions set, such as Hampered from a dormant Grappled.
 */
function dormantStatuses(
	statuses: ReadonlySet<string>,
	dormantByRules: ReadonlySet<string>,
): Set<string> {
	const dormant = new Set([...statuses].filter((status) => dormantByRules.has(status)));
	if (!dormant.size) return dormant;
	for (const [condition, relation] of Object.entries(
		config().conditionTriggerRelationships ?? {},
	)) {
		if (!statuses.has(condition) || dormant.has(condition)) continue;
		const setBy = relation.triggeredBy.filter((trigger) => statuses.has(trigger));
		if (setBy.length && setBy.every((trigger) => dormant.has(trigger))) dormant.add(condition);
	}
	return dormant;
}

/** A rule that a dormant condition's own effect gives, such as the damage of Swallowed. */
function isDormantConditionRule(rule: ImmunityRuleLike, dormant: ReadonlySet<string>): boolean {
	const statuses = (rule.parentDocument as { statuses?: ReadonlySet<string> } | null | undefined)
		?.statuses;
	if (!statuses || !rule.id) return false;
	const rules = config().conditionRules ?? {};
	return [...statuses].some(
		(status) => dormant.has(status) && (rules[status] ?? []).some((own) => own.id === rule.id),
	);
}

function isDormantCondition(
	creature: ConditionHolder | null | undefined,
	conditionId: string,
): boolean {
	return (
		(creature?.system as DormantConditionData | undefined)?.dormantConditions?.has(conditionId) ??
		false
	);
}

/** The creature has the condition, and it is not dormant. */
function hasWorkingCondition(
	creature: ConditionHolder | null | undefined,
	conditionId: string,
): boolean {
	return !!creature?.statuses?.has(conditionId) && !isDormantCondition(creature, conditionId);
}

interface StatusToken {
	document?: { hasStatusEffect?: (statusId: string) => boolean };
	_onApplyStatusEffect?: (statusId: string, active: boolean) => void;
}

/**
 * Foundry acts on Blinded and Invisible by itself (vision, detection, the invisible look).
 * When one of them starts or stops being dormant, the creature's tokens apply it again.
 * Returns the dormant ones, for the next prepare; the first prepare refreshes nothing.
 */
function refreshDormantTokenStatuses(
	actor: { getActiveTokens?: () => unknown[] },
	dormant: ReadonlySet<string>,
	before: string | undefined,
): string {
	const special = [
		CONFIG.specialStatusEffects?.BLIND,
		CONFIG.specialStatusEffects?.INVISIBLE,
	].filter((id): id is string => !!id);
	const now = special.filter((id) => dormant.has(id));
	const key = now.join(',');
	if (before === undefined || before === key) return key;
	const was = new Set(before ? before.split(',') : []);
	const changed = special.filter((id) => was.has(id) !== dormant.has(id));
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
	conditionsMadeDormant,
	hasWorkingCondition,
	dormantStatuses,
	isDormantCondition,
	isDormantConditionRule,
	refreshDormantTokenStatuses,
};
