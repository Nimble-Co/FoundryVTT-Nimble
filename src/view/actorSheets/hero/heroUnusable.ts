import { type UnusableGroup, type UnusableNoun, unusableGroup } from '../shared/unusableGroup.ts';
import type { HeroRowGroup, HeroRowView } from './heroRows.ts';
import type { HeroSheetContext } from './heroSource.ts';

/** You can read it, edit it, move it or delete it, but not use it. Its charges still show. */
function unusableRow(row: HeroRowView): HeroRowView {
	return {
		...row,
		cost: { uses: row.cost.uses, text: row.cost.text },
		state: undefined,
		tag: undefined,
		tagOn: undefined,
		use: null,
		choice: null,
		indent: undefined,
	};
}

/**
 * Takes the rows of Unusable things out of the groups, in the order of the tab, for the tab's Unusable group.
 * A group or subgroup that has only Unusable rows goes, unless it has a hint.
 */
export function withoutUnusable(
	groups: HeroRowGroup[],
	noun: UnusableNoun,
	context: HeroSheetContext,
): { groups: HeroRowGroup[]; unusable: UnusableGroup<HeroRowView> | null } {
	const unusable: HeroRowView[] = [];
	const usable = (rows: HeroRowView[]) =>
		rows.filter((row) => {
			if (row.unusable) unusable.push(unusableRow(row));
			return !row.unusable;
		});
	const kept = groups.flatMap((group): HeroRowGroup[] => {
		const rows = usable(group.rows);
		const subgroups = group.subgroups
			?.map((sub) => ({ ...sub, rows: usable(sub.rows) }))
			.filter((sub) => sub.rows.length);
		const hadRows = group.rows.length + (group.subgroups?.length ?? 0) > 0;
		if (hadRows && !rows.length && !subgroups?.length && !group.hint) return [];
		return [{ ...group, rows, ...(subgroups ? { subgroups } : {}) }];
	});
	return { groups: kept, unusable: unusableGroup(unusable, noun, context) };
}
