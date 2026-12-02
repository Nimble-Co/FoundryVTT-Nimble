<!--
@component
The Actions tab: what you do on your turn (weapons, features, spells in combat, heroic actions) and the reactions.
At a wide tab the reactions are in a second column. In one column the reactions come first when it is not your turn.
While transformed, what the hero cannot use is in a closed group under both columns.
-->
<script lang="ts">
	import type { HeroActionsTabProps } from '#types/components/actorSheets/HeroActionsTab.d.ts';
	import ExpandAllButton from '../../parts/ExpandAllButton.svelte';
	import { setOpenRows } from '../../shared/sheetUiState.ts';
	import { tabRowIds } from '../../shared/tabRowIds.ts';
	import HeroRowGroupList from './HeroRowGroupList.svelte';
	import HeroUnusableGroup from './HeroUnusableGroup.svelte';

	let { view, ui, perform, columns }: HeroActionsTabProps = $props();

	const rowIds = $derived(tabRowIds([...view.turnGroups, ...view.reactionGroups], view.unusable));
	const allOpen = $derived(rowIds.length > 0 && rowIds.every((id) => ui.openRows.includes(id)));
	const lists = $derived(
		columns === 1 && view.reactionsFirst
			? [view.reactionGroups, view.turnGroups]
			: [view.turnGroups, view.reactionGroups],
	);
</script>

<div class="bar">
	<ExpandAllButton {allOpen} onclick={() => setOpenRows(ui, allOpen ? [] : rowIds)} />
</div>
<div class="lists" class:two={columns === 2}>
	{#each lists as groups, index (index)}
		<HeroRowGroupList {groups} {ui} {perform} />
	{/each}
</div>
<div class="bottom">
	<HeroUnusableGroup group={view.unusable} {ui} {perform} />
</div>

<style>
	.bar {
		max-width: calc(2 * var(--nimble-column, 50%) + var(--nimble-column-gap, 0px));
		display: flex;
		justify-content: flex-end;
		align-items: center;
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
