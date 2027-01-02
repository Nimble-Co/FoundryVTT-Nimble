<!--
@component
The Abilities tab: the ability groups in columns, as a stat block. A click on a card rolls or posts it; the arrow
shows or hides its text, which starts open; the pen opens its window. An attack sequence is a note above its actions.
Drag a card to reorder it in its group, or to put an action in or out of an attack sequence. On a touch screen
you drag only in edit mode. Each entry, with its edit mode, is a MonsterAbilityEntry. While transformed,
End transformation is the last card of the Actions, and the Unusable abilities are in a closed group at the bottom,
with no roll and no drag.
-->
<script lang="ts">
	import type { MonsterAbilitiesTabProps } from '#types/components/actorSheets/MonsterAbilitiesTab.d.ts';
	import AbilityCard from '../../parts/AbilityCard.svelte';
	import GroupHeading from '../../parts/GroupHeading.svelte';
	import UnusableGroup from '../../parts/UnusableGroup.svelte';
	import { isCardOpen, toggleCard, toggleGroup } from '../../shared/sheetUiState.ts';
	import { abilityDrag } from './abilityDrag.svelte.ts';
	import MonsterAbilityEntry from './MonsterAbilityEntry.svelte';

	let { view, ui, perform }: MonsterAbilitiesTabProps = $props();

	const uid = $props.id();
	const drag = abilityDrag(() => ({ view, ui, perform }));
</script>

{#if view.groups.length || view.nearby}
	<div class="columns">
		{#if view.nearby}
			<section class="group">
				<GroupHeading label={view.nearby.label} plain />
				{#each view.nearby.entries as offer (offer.id)}
					<AbilityCard
						id="{uid}-{offer.id}"
						name={offer.name}
						img={offer.img}
						kind="roll"
						range={offer.source}
						onuse={ui.editing ? undefined : () => perform(offer.intent)}
					/>
				{/each}
			</section>
		{/if}
		{#each view.groups as group (group.id)}
			<section class="group">
				<GroupHeading label={group.label} tone={group.tone} plain />
				{#each group.entries as entry (entry.id)}
					{@const line = drag.lineOf(entry)}
					<div
						class="entry"
						class:above={line === 'above'}
						class:below={line === 'below'}
						class:nest={line === 'nest'}
						class:nested={entry.kind === 'card' && entry.nested}
						data-row-id={entry.id}
						draggable={entry.drag ? 'true' : undefined}
						role="presentation"
						onpointerdown={drag.onpointerdown}
						ondragstart={(event) => drag.ondragstart(entry, event)}
						ondragover={(event) => drag.ondragover(entry, event)}
						ondragleave={(event) => drag.ondragleave(entry, event)}
						ondragend={drag.ondragend}
						ondrop={(event) => drag.ondrop(entry, event)}
					>
						<MonsterAbilityEntry {entry} {ui} {perform} {uid} />
					</div>
				{/each}
				{#if group.end}
					{@const end = group.end}
					<AbilityCard
						id="{uid}-{end.id}"
						name={end.label}
						icon={end.icon}
						act={{ icon: end.icon, hint: end.hint }}
						description={end.description}
						bind:open={() => isCardOpen(ui, end.id), () => toggleCard(ui, end.id)}
						onuse={ui.editing ? undefined : () => perform(end.intent)}
					/>
				{/if}
			</section>
		{/each}
	</div>
{:else if !view.unusable}
	<p class="empty">{view.empty}</p>
{/if}
{#if view.unusable}
	<div class="bottom">
		<UnusableGroup
			group={view.unusable}
			open={ui.openGroups.includes(view.unusable.id)}
			ontoggle={() => view.unusable && toggleGroup(ui, view.unusable.id)}
		>
			<div class="columns">
				{#each view.unusable.rows as entry (entry.id)}
					<div class="entry" data-row-id={entry.id}>
						<MonsterAbilityEntry {entry} {ui} {perform} {uid} />
					</div>
				{/each}
			</div>
		</UnusableGroup>
	</div>
{/if}

<style>
	.bottom {
		width: var(--nimble-columns-width, auto);
	}
	.columns {
		width: var(--nimble-columns-width, auto);
		column-width: var(--nimble-column, 280px);
		column-gap: var(--nimble-column-gap, 18px);
	}
	.group {
		break-inside: avoid;
		margin-bottom: 8px;
	}
	.entry {
		position: relative;
		break-inside: avoid;
		border-radius: 4px;
	}
	.above::before,
	.below::after,
	.nest::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		height: 2px;
		border-radius: 1px;
		background: var(--nimble-ui-own);
		pointer-events: none;
	}
	.above::before {
		top: -3px;
	}
	.below::after,
	.nest::after {
		bottom: 1px;
	}
	.nest::after {
		left: 14px;
	}
	.empty {
		margin: 8px 4px;
		font-size: 0.813rem;
		color: var(--nimble-ui-ink-muted);
	}
</style>
