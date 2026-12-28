<!--
@component
Groups of rows under their headings. A group hint is a muted line under its rows, and its subgroups
(the selection groups of a class) follow under quiet subheadings.
With `flow`, the groups flow in columns about 300 px wide, and a group never breaks over two columns.
With `split`, the rows of each group are in two columns. Rows side by side share a height, so a row that opens stays in its column.
An indented row stays in the column of the row above it.
-->
<script lang="ts">
	import type { HeroRowGroupListProps } from '#types/components/actorSheets/HeroRowGroupList.d.ts';
	import type { HeroRowView } from '../heroRows.ts';
	import GroupHeading from '../../parts/GroupHeading.svelte';
	import HeroRow from './HeroRow.svelte';

	let { groups, ui, perform, flow = false, split = false }: HeroRowGroupListProps = $props();

	/** The rows of the first column: half of them, and the rest of an attack sequence that starts there. */
	function firstColumn(rows: HeroRowView[]): number {
		const half = Math.ceil(rows.length / 2);
		const next = rows.findIndex((row, index) => index >= half && !row.indent);
		return next < 0 ? rows.length : next;
	}
</script>

<div class="list" class:flow>
	{#each groups as group, index (group.id)}
		<section class="group">
			<GroupHeading
				label={group.label}
				note={group.note}
				noteTone="muted"
				now={group.now}
				flush={index === 0}
				editing={ui.editing}
			/>
			<div class:split style:--rows={split ? firstColumn(group.rows) : undefined}>
				{#each group.rows as row (row.id)}
					<HeroRow {row} {ui} {perform} />
				{/each}
			</div>
			{#if group.hint}<p class="hint">{group.hint}</p>{/if}
			{#each group.subgroups ?? [] as sub (sub.id)}
				<div class="sub">
					<GroupHeading label={sub.label} plain />
					{#each sub.rows as row (row.id)}
						<HeroRow {row} {ui} {perform} />
					{/each}
				</div>
			{/each}
		</section>
	{/each}
</div>

<style>
	.list {
		min-width: 0;
	}
	.flow {
		width: var(--nimble-columns-width, auto);
		column-width: var(--nimble-column, 300px);
		column-gap: var(--nimble-column-gap, 24px);
	}
	.split {
		display: grid;
		grid-template: repeat(var(--rows), auto) / repeat(2, minmax(0, var(--nimble-column, 1fr)));
		grid-auto-flow: column;
		column-gap: var(--nimble-column-gap, 24px);
		align-items: start;
	}
	.group {
		break-inside: avoid;
		margin-bottom: 8px;
	}
	.sub {
		margin-top: 6px;
	}
	.hint {
		margin: 4px 8px 0 34px;
		font-size: 0.781rem;
		line-height: 1.35;
		color: var(--nimble-ui-ink-muted);
	}
</style>
