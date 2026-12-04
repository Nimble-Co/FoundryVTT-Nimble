import { isDerivedConditionsAutomationEnabled } from '../../settings/automationSettings.js';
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

/** What the actor's prepare writes on `system`. */
interface DormantConditionData {
	/** the conditions that Condition Immunity rules make dormant, on the creature or not */
	dormantImmunities?: Set<string>;
	/** the creature's conditions that do nothing now */
	dormantConditions?: Set<string>;
}

interface StatusEffectLike {
	statuses?: ReadonlySet<string>;
	origin?: string | null;
}

interface ConditionHolder {
	statuses?: ReadonlySet<string>;
	system?: unknown;
}

interface TriggerConfig {
	conditionTriggerRelationships?: Record<string, { triggeredBy: readonly string[] }>;
	conditionLinkedConditions?: Record<string, readonly string[]>;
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
 * The creature's conditions that do nothing now: each dormant one, a condition that only a dormant
 * one brings on its effect (Incapacitated with Petrified), and a Hampered that Linked Conditions
 * set only for dormant conditions. A Hampered with a source, such as a spell, still works.
 */
function dormantStatuses(
	statuses: ReadonlySet<string>,
	dormantByRules: ReadonlySet<string>,
	effects: Iterable<StatusEffectLike> = [],
): Set<string> {
	const dormant = new Set([...statuses].filter((status) => dormantByRules.has(status)));
	if (!dormant.size) return dormant;
	const all = [...effects];
	const carriers = (status: string) => all.filter((effect) => effect.statuses?.has(status));
	const linked = config().conditionLinkedConditions ?? {};
	for (const status of statuses) {
		const from = carriers(status);
		const broughtByDormant = (effect: StatusEffectLike) =>
			[...(effect.statuses ?? [])].some(
				(other) => dormant.has(other) && (linked[other] ?? []).includes(status),
			);
		if (!dormant.has(status) && from.length && from.every(broughtByDormant)) dormant.add(status);
	}
	if (!isDerivedConditionsAutomationEnabled()) return dormant;
	for (const [condition, relation] of Object.entries(
		config().conditionTriggerRelationships ?? {},
	)) {
		if (!statuses.has(condition) || dormant.has(condition)) continue;
		if (carriers(condition).some((effect) => effect.origin)) continue;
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
	before: ReadonlySet<string> | undefined,
): ReadonlySet<string> {
	const foundryStatuses = [
		CONFIG.specialStatusEffects?.BLIND,
		CONFIG.specialStatusEffects?.INVISIBLE,
	].filter((id): id is string => !!id);
	const dormantNow = new Set(foundryStatuses.filter((id) => dormant.has(id)));
	if (!before) return dormantNow;
	const changed = foundryStatuses.filter((id) => before.has(id) !== dormantNow.has(id));
	if (!changed.length) return before;
	queueMicrotask(() => {
		for (const token of (actor.getActiveTokens?.() ?? []) as StatusToken[]) {
			for (const id of changed) {
				token._onApplyStatusEffect?.(id, token.document?.hasStatusEffect?.(id) ?? false);
			}
		}
	});
	return dormantNow;
}

export {
	conditionsMadeDormant,
	type DormantConditionData,
	hasWorkingCondition,
	dormantStatuses,
	isDormantCondition,
	isDormantConditionRule,
	refreshDormantTokenStatuses,
};
