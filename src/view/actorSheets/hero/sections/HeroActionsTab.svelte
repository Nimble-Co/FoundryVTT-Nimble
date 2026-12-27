<!--
@component
The Actions tab: what you do on your turn (weapons, features, spells in combat, heroic actions) and the reactions.
At a wide tab the reactions are in a second column. In one column the reactions come first when it is not your turn.
While transformed, what the hero cannot use is in a closed group under both columns.
The switch shows one group alone. It goes back to All when the group is gone, or when a choice step is open in a group that it hides.
-->
<script lang="ts">
	import type { HeroActionsTabProps } from '#types/components/actorSheets/HeroActionsTab.d.ts';
	import ExpandAllButton from '../../parts/ExpandAllButton.svelte';
	import ViewSwitch from '../../parts/ViewSwitch.svelte';
	import { setActionsGroup, setOpenRows } from '../../shared/sheetUiState.ts';
	import { tabRowIds } from '../../shared/tabRowIds.ts';
	import HeroRowGroupList from './HeroRowGroupList.svelte';
	import HeroUnusableGroup from './HeroUnusableGroup.svelte';

	let { view, ui, perform, columns }: HeroActionsTabProps = $props();

	const allGroups = $derived([...view.turnGroups, ...view.reactionGroups]);
	const allRowIds = $derived(tabRowIds(allGroups, view.unusable));
	const picked = $derived(
		allGroups.find((group) => group.id === ui.actionsGroup && group.rows.length) ?? null,
	);
	const hidesChoice = $derived(
		!!picked &&
			!!ui.choiceStep &&
			allRowIds.includes(ui.choiceStep) &&
			!picked.rows.some((row) => row.id === ui.choiceStep),
	);
	/** null = All */
	const shownGroup = $derived(hidesChoice ? null : picked);
	const unusable = $derived(shownGroup ? null : view.unusable);
	const rowIds = $derived(shownGroup ? tabRowIds([shownGroup], null) : allRowIds);
	const allOpen = $derived(rowIds.length > 0 && rowIds.every((id) => ui.openRows.includes(id)));
	const otherOpenRows = $derived(ui.openRows.filter((id) => !rowIds.includes(id)));
	const lists = $derived.by(() => {
		// One group keeps the id of its list, so an open choice step keeps its picks on All.
		if (shownGroup) {
			const id = view.turnGroups.includes(shownGroup) ? 'turn' : 'reactions';
			return [{ id, groups: [shownGroup] }];
		}
		const turn = { id: 'turn', groups: view.turnGroups };
		const reactions = { id: 'reactions', groups: view.reactionGroups };
		return columns === 1 && view.reactionsFirst ? [reactions, turn] : [turn, reactions];
	});

	$effect(() => {
		if (!shownGroup && ui.actionsGroup !== 'all') setActionsGroup(ui, 'all');
	});
</script>

<div class="bar">
	<ViewSwitch
		options={view.filter.options}
		value={shownGroup?.id ?? 'all'}
		label={view.filter.label}
		wrap
		onchange={(value) => setActionsGroup(ui, value)}
	/>
	<ExpandAllButton
		{allOpen}
		onclick={() => setOpenRows(ui, allOpen ? otherOpenRows : [...otherOpenRows, ...rowIds])}
	/>
</div>
<div class="lists" class:two={columns === 2}>
	{#each lists as { id, groups } (id)}
		<HeroRowGroupList {groups} {ui} {perform} />
	{/each}
</div>
<div class="bottom">
	<HeroUnusableGroup group={unusable} {ui} {perform} />
</div>

<style>
	.bar {
		max-width: calc(2 * var(--nimble-column, 50%) + var(--nimble-column-gap, 0px));
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 8px;
		margin: 0 0 6px;
	}
	.bottom {
		max-width: calc(2 * var(--nimble-column, 50%) + var(--nimble-column-gap, 0px));
	}
	.two {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, var(--nimble-column, 1fr)));
		gap: 0 24px;
		align-items: start;
	}
</style>
