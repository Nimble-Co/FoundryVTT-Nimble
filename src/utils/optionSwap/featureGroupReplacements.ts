import { actorRules } from '#utils/actor/actorRules.js';
import { shownItemName } from '#utils/documents/shownItemName.js';

/** What the hero chooses from in place of one feature group, and the words of that choice. */
export interface FeatureGroupReplacement {
	groups: string[];
	/** empty: the option keeps its own label */
	label: string;
	/** The name of the item whose rule replaces the group. */
	source?: string;
}

export type FeatureGroupReplacements = ReadonlyMap<string, FeatureGroupReplacement>;

interface ReplaceRuleLike {
	type?: string;
	group?: string;
	groups?: string[];
	label?: string;
	parentDocument?: Parameters<typeof shownItemName>[0];
	test?: () => boolean;
}

/**
 * The feature groups that the hero's Replace Feature Group rules replace now, by the group a
 * level-up option names. The first rule for a group wins; a rule that names no new group does
 * nothing.
 */
export function featureGroupReplacementsOf(actor: {
	rules?: unknown;
}): Map<string, FeatureGroupReplacement> {
	const replacements = new Map<string, FeatureGroupReplacement>();
	for (const rule of actorRules<ReplaceRuleLike>(actor)) {
		if (rule?.type !== 'replaceFeatureGroup') continue;
		const group = rule.group?.trim() ?? '';
		const groups = (rule.groups ?? []).map((entry) => entry.trim()).filter(Boolean);
		if (!group || groups.length === 0 || replacements.has(group)) continue;
		if (rule.test && !rule.test()) continue;
		replacements.set(group, {
			groups,
			label: rule.label?.trim() ?? '',
			source: rule.parentDocument ? shownItemName(rule.parentDocument) : '',
		});
	}
	return replacements;
}

/** The groups in place of `groups`, each group once, in their order. */
export function replaceFeatureGroups(
	groups: readonly string[],
	replacements: FeatureGroupReplacements,
): string[] {
	return [...new Set(groups.flatMap((group) => replacements.get(group)?.groups ?? [group]))];
}

/** A level-up option with its groups replaced, and the label of the first rule that has one. */
export function replacedOption<T extends { label?: string; selectionGroups?: string[] }>(
	option: T,
	replacements: FeatureGroupReplacements,
): T {
	const groups = option.selectionGroups ?? [];
	const used = groups.flatMap((group) => replacements.get(group) ?? []);
	if (used.length === 0) return option;
	const label = used.find((replacement) => replacement.label)?.label;
	return {
		...option,
		selectionGroups: replaceFeatureGroups(groups, replacements),
		...(label ? { label } : {}),
	};
}
