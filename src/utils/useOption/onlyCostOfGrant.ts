import type { ChosenUseOption, UseOption, UseOptionGroup } from '#types/useOption.d.ts';
import type { GrantedSpellLink } from '../spell/grantedSpellLink.js';

/**
 * On a Granted Spell whose source item has an option that is the only cost of its Granted Spells,
 * the spell's own cost is not a choice. That option comes first under Spend, and the other Spend
 * options stay.
 */
export function withOnlyCostOfGrant(
	groups: UseOptionGroup[],
	link: GrantedSpellLink | null,
): UseOptionGroup[] {
	if (!link) return groups;
	return groups.map((group) => {
		if (!group.spend) return group;
		const fromGrant = (option: UseOption) => option.onlyCostOfGrantsFrom === link.item;
		const first = group.options.filter(fromGrant);
		if (first.length === 0) return group;
		const others = group.options.filter((option) => !fromGrant(option));
		return { ...group, options: [...first, ...others], withoutOwnCost: true };
	});
}

/** The option that pays when the player chooses none of the group: only a Spend group without the spell's own cost has one. */
export function defaultSpendOption(group: UseOptionGroup): UseOption | null {
	return group.withoutOwnCost ? (group.options[0] ?? null) : null;
}

/** The chosen options, and the default option of each group when none of it is chosen. */
export function withRequiredSpend(
	groups: readonly UseOptionGroup[],
	chosen: readonly ChosenUseOption[] = [],
): ChosenUseOption[] {
	const required = groups.flatMap((group) => {
		const fallback = defaultSpendOption(group);
		const picked = chosen.some((each) => group.options.some((option) => option.key === each.key));
		return fallback && !picked ? [{ key: fallback.key }] : [];
	});
	return [...chosen, ...required];
}
