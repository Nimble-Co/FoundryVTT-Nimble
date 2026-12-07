<!--
@component
A list of the Form tab that items are dropped on, as Always keep, Never keep and More abilities: the items, each with
a remove button, and a dashed drop zone under them.
-->
<script lang="ts" generics="Key extends string | number">
	import type { DroppedItemListProps } from '#types/components/EffectSheet.d.ts';
	import localize from '#utils/localize.js';

	let { label, items, zoneIcon, zoneText, onremove, ondrop }: DroppedItemListProps<Key> = $props();

	const TAB = 'NIMBLE.transformation.formTab';
	let over = $state(false);
</script>

{#if items.length}
	<ul class="items" aria-label={label}>
		{#each items as item (item.key)}
			<li class="item" class:with-info={item.info !== undefined}>
				{#if item.img}<img src={item.img} alt="" />{/if}
				{#if item.info !== undefined}
					<span class="item-name">
						<b>{item.name}</b>
						<small>{item.info}</small>
					</span>
				{:else}
					<span class="item-name">{item.name}</span>
				{/if}
				<button
					type="button"
					class="nimble-u-reset-button remove"
					aria-label={localize(`${TAB}.removeItem`, { name: item.name })}
					data-tooltip={localize(`${TAB}.removeItem`, { name: item.name })}
					onclick={() => onremove(item.key)}><i class="fa-solid fa-xmark"></i></button
				>
			</li>
		{/each}
	</ul>
{/if}
<div
	class="zone"
	class:over
	role="group"
	aria-label={label}
	ondragover={(event) => {
		event.preventDefault();
		over = true;
	}}
	ondragleave={() => (over = false)}
	ondrop={(event) => {
		over = false;
		ondrop(event);
	}}
>
	{#if zoneIcon}<i class={zoneIcon}></i>{/if}{zoneText ?? localize(`${TAB}.dragItems`)}
</div>

<style>
	.zone {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		min-height: 36px;
		padding: 4px 8px;
		border: 1px dashed var(--nimble-ui-ring);
		border-radius: 4px;
		font-size: 0.812rem;
		font-weight: 600;
		color: var(--nimble-ui-ink-muted);
		text-align: center;
	}
	.zone.over {
		border-color: var(--nimble-ui-highlight);
		background: var(--nimble-ui-hover);
	}
	.remove {
		flex: none;
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border-radius: 4px;
		color: var(--nimble-ui-ink-dim);
	}
	.remove:hover {
		color: var(--nimble-ui-ink);
		background: var(--nimble-ui-hover);
	}
	.items {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: 0 0 4px;
		padding: 0;
		list-style: none;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		min-height: 28px;
		font-size: 0.812rem;
		font-weight: 500;
	}
	.item img {
		flex: none;
		width: 24px;
		height: 24px;
		border: 0;
		border-radius: 3px;
		object-fit: cover;
	}
	.with-info {
		min-height: 44px;
	}
	.with-info img {
		width: 40px;
		height: 40px;
		border-radius: 4px;
	}
	.with-info b,
	.with-info small {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.with-info b {
		font-size: 0.875rem;
		font-weight: 700;
	}
	.with-info small {
		font-size: 0.781rem;
		color: var(--nimble-ui-ink-muted);
	}
	.item-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
