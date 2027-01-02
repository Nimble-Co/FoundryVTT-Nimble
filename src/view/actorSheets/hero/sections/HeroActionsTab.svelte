<!--
@component
The Actions tab: what you do on your turn (weapons, features, summoning spells and other spells in combat, heroic actions) and the reactions.
At a wide tab the reactions are in a second column. In one column the reactions come first when it is not your turn.
While transformed, what the hero cannot use is in a closed group under both columns.
The Show menu shows one group alone, over both columns. It goes back to All when that group is gone. It also goes back when outside code shows this tab, unless that code opens a choice step in the group.
-->
<script lang="ts">
	import type { HeroActionsTabProps } from '#types/components/actorSheets/HeroActionsTab.d.ts';
	import ExpandAllButton from '../../parts/ExpandAllButton.svelte';
	import FilterMenu from '../../shared/FilterMenu.svelte';
	import { ALL_ACTIONS } from '../../shared/sheetUiState.ts';
	import { heroActionsTabControls } from './heroActionsTabControls.svelte.ts';
	import HeroRowGroupList from './HeroRowGroupList.svelte';
	import HeroUnusableGroup from './HeroUnusableGroup.svelte';

	let { view, ui, perform, columns }: HeroActionsTabProps = $props();

	const c = heroActionsTabControls(() => ({ view, ui, perform, columns }));
</script>

<div class="bar">
	<FilterMenu
		options={c.options}
		value={c.shownGroup?.id ?? ALL_ACTIONS}
		label={view.showMenu.label}
		prefix={view.showMenu.show}
		filtered={!!c.shownGroup}
		onchange={c.pickGroup}
	/>
	<ExpandAllButton allOpen={c.allOpen} onclick={c.expandAll} />
</div>
<div class="lists" class:two={columns === 2 && !c.shownGroup}>
	{#each c.lists as { id, groups } (id)}
		<HeroRowGroupList {groups} {ui} {perform} split={columns === 2 && !!c.shownGroup} />
	{/each}
</div>
<div class="bottom">
	<HeroUnusableGroup group={c.shownGroup ? null : view.unusable} {ui} {perform} />
</div>

<style>
	.bar {
		max-width: calc(2 * var(--nimble-column, 50%) + var(--nimble-column-gap, 0px));
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
		margin: 0 0 6px;
	}
	.lists,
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
