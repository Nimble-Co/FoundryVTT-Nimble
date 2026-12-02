<!--
@component
The Unusable group of a hero tab, under the other groups. Its rows have no use button; the pen, the delete,
the equip tag, the count and Move to and Give to work as in the other groups. Each tab keeps its own open state.
-->
<script lang="ts">
	import type { HeroUnusableGroupProps } from '#types/components/actorSheets/HeroUnusableGroup.d.ts';
	import UnusableGroup from '../../parts/UnusableGroup.svelte';
	import { toggleGroup } from '../../shared/sheetUiState.ts';
	import HeroRow from './HeroRow.svelte';

	let { group, ui, perform, flow = false }: HeroUnusableGroupProps = $props();
</script>

{#if group}
	{@const id = group.id}
	<div class="place" class:flow>
		<UnusableGroup
			label={group.label}
			note={group.note}
			open={ui.openGroups.includes(id)}
			ontoggle={() => toggleGroup(ui, id)}
		>
			<div class="rows" class:flow>
				{#each group.rows as row (row.id)}
					<div class="row"><HeroRow {row} {ui} {perform} /></div>
				{/each}
			</div>
		</UnusableGroup>
	</div>
{/if}

<style>
	.place.flow {
		width: var(--nimble-columns-width, auto);
	}
	.rows.flow {
		column-width: var(--nimble-column, 300px);
		column-gap: var(--nimble-column-gap, 24px);
	}
	.row {
		break-inside: avoid;
	}
</style>
