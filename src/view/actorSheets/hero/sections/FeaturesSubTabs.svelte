<!--
@component
The Features / Companions tablist, the same shape the Inventory tab uses for My Inventory and Party
Inventory. Both lists live on the Features tab, so both render this.
-->
<script lang="ts">
	import type { FeaturesSubTabsProps } from '#types/components/actorSheets/FeaturesSubTabs.d.ts';
	import localize from '#utils/localize.js';
	import { setFeaturesCompanions } from '../../shared/sheetUiState.ts';

	let { ui }: FeaturesSubTabsProps = $props();

	const LISTS = 'NIMBLE.actorSheet.hero.features.lists';
</script>

<div class="tabs" role="tablist" aria-label={localize(`${LISTS}.label`)}>
	<button
		type="button"
		form=""
		role="tab"
		class="nimble-u-reset-button tab"
		aria-selected={!ui.featuresCompanions}
		onclick={() => setFeaturesCompanions(ui, false)}
	>
		{localize(`${LISTS}.features`)}
	</button>
	<button
		type="button"
		form=""
		role="tab"
		class="nimble-u-reset-button tab"
		aria-selected={ui.featuresCompanions}
		onclick={() => setFeaturesCompanions(ui, true)}
	>
		{localize(`${LISTS}.companions`)}
	</button>
</div>

<style>
	.tabs {
		display: flex;
		gap: 4px;
		margin: 0 0 8px;
		border-bottom: 1px solid var(--nimble-ui-line);
	}
	.tab {
		padding: 6px 10px;
		border-bottom: 2px solid transparent;
		font: 700 0.75rem/1 var(--nimble-primary-font);
		color: var(--nimble-ui-ink-muted);
	}
	.tab[aria-selected='true'] {
		color: var(--nimble-ui-ink);
		border-bottom-color: var(--nimble-ui-own);
	}
	.tab:hover,
	.tab:focus-visible {
		color: var(--nimble-ui-ink);
		outline: none;
	}
</style>
