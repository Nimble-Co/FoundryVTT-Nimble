import type { HeroActionsTabProps } from '#types/components/actorSheets/HeroActionsTab.d.ts';
import { ALL_ACTIONS, setActionsGroup, setOpenRows } from '../../shared/sheetUiState.ts';
import { tabRowIds } from '../../shared/tabRowIds.ts';

/** The group that shows, the lists of rows, and Expand all. Call it while the component starts. */
export function heroActionsTabControls(props: () => HeroActionsTabProps) {
	const view = $derived(props().view);
	const ui = $derived(props().ui);

	const allLists = $derived.by(() => {
		const turn = { id: 'turn', groups: view.turnGroups };
		const reactions = { id: 'reactions', groups: view.reactionGroups };
		return props().columns === 1 && view.reactionsFirst ? [reactions, turn] : [turn, reactions];
	});
	const pickable = $derived(
		allLists.flatMap(({ groups }) => groups).filter((group) => group.rows.length),
	);
	const allRowIds = $derived(
		tabRowIds([...view.turnGroups, ...view.reactionGroups], view.unusable),
	);
	const hiddenBy = (groupId: string) => {
		const group = pickable.find(({ id }) => id === groupId);
		if (!group) return [];
		const shown = tabRowIds([group], null);
		return allRowIds.filter((id) => !shown.includes(id));
	};
	/** null = All */
	const shownGroup = $derived.by(() => {
		if (ui.choiceStep && hiddenBy(ui.actionsGroup).includes(ui.choiceStep)) return null;
		return pickable.find(({ id }) => id === ui.actionsGroup) ?? null;
	});
	const rowIds = $derived(shownGroup ? tabRowIds([shownGroup], null) : allRowIds);
	const allOpen = $derived(rowIds.length > 0 && rowIds.every((id) => ui.openRows.includes(id)));
	// One group stays in its own list, so an open choice step keeps its picks.
	const lists = $derived(
		shownGroup
			? allLists
					.filter(({ groups }) => groups.includes(shownGroup))
					.map(({ id }) => ({ id, groups: [shownGroup] }))
			: allLists,
	);

	$effect(() => {
		if (!shownGroup && ui.actionsGroup !== ALL_ACTIONS) setActionsGroup(ui, ALL_ACTIONS, []);
	});

	return {
		get options() {
			return [
				{ value: ALL_ACTIONS, label: view.showMenu.all },
				...pickable.map(({ id, label }) => ({ value: id, label })),
			];
		},
		get shownGroup() {
			return shownGroup;
		},
		get lists() {
			return lists;
		},
		get allOpen() {
			return allOpen;
		},
		pickGroup(groupId: string) {
			setActionsGroup(ui, groupId, hiddenBy(groupId));
		},
		expandAll() {
			const others = ui.openRows.filter((id) => !rowIds.includes(id));
			setOpenRows(ui, allOpen ? others : [...others, ...rowIds]);
		},
	};
}
