<!--
@component
The small window that asks which item a Use an Item step uses, when the creature has more than one.
A list of spells shows one tier at a time, with a tab for each tier.
-->
<script lang="ts">
	import type { StepItemWindowProps } from '#types/components/StepItemWindow.d.ts';
	import { tick, untrack } from 'svelte';
	import localize from '#utils/localize.js';
	import PickList from './components/PickList.svelte';
	import RollWindow from './components/RollWindow.svelte';

	let { dialog, title, icon, items }: StepItemWindowProps = $props();

	let picked = $state(untrack(() => items[0]?.id ?? ''));

	const tiers = $derived.by(() => {
		if (!items.length || items.some((item) => item.tier === undefined)) return [];
		const counts = new Map<number, number>();
		for (const { tier } of items) counts.set(tier as number, (counts.get(tier as number) ?? 0) + 1);
		return [...counts].sort(([a], [b]) => a - b).map(([tier, count]) => ({ tier, count }));
	});

	let shownTier = $state(untrack(() => items[0]?.tier ?? 0));

	const pickedTier = $derived(items.find((item) => item.id === picked)?.tier);

	const shown = $derived(tiers.length ? items.filter((item) => item.tier === shownTier) : items);

	function showTier(tier: number) {
		shownTier = tier;
		void tick().then(() => dialog.setPosition?.({}));
	}
</script>

<RollWindow
	{title}
	{icon}
	rollIcon={icon}
	rollLabel={localize('NIMBLE.useItemStep.window.use')}
	oncancel={() => dialog.close()}
	onroll={() => dialog.submitActivation(picked)}
>
	{#if tiers.length}
		<span class="lb">{localize('NIMBLE.useItemStep.window.spells')}</span>
		<div class="tiers" role="tablist" aria-label={localize('NIMBLE.useItemStep.window.tiers')}>
			{#each tiers as { tier, count } (tier)}
				<button
					type="button"
					role="tab"
					class="tier"
					class:tier--shown={tier === shownTier}
					aria-selected={tier === shownTier}
					onclick={() => showTier(tier)}
				>
					{localize(`NIMBLE.spells.tiers.tier${tier}`)}
					<span class="tier__count">{count}</span>
					{#if tier === pickedTier}<i class="tier__tick fa-solid fa-check" aria-hidden="true"
						></i>{/if}
				</button>
			{/each}
		</div>
	{/if}
	<PickList
		label={localize(
			tiers.length ? 'NIMBLE.useItemStep.window.spells' : 'NIMBLE.useItemStep.window.items',
		)}
		labelHidden={tiers.length > 0}
		compact={tiers.length > 0}
		options={shown}
		{picked}
		onpick={(id) => (picked = id)}
	/>
</RollWindow>

<style lang="scss">
	.tiers {
		display: flex;
		border: 1px solid var(--nimble-ui-ring);
		border-radius: 4px;
		overflow: hidden;
	}

	.tier {
		flex: 1;
		height: auto;
		margin: 0;
		padding: 5px 0;
		border: none;
		border-inline-start: 1px solid var(--nimble-ui-ring);
		border-radius: 0;
		background: none;
		font-size: 0.812rem;
		font-weight: 600;
		line-height: 1.25;
		color: var(--nimble-ui-ink-muted);

		&:first-child {
			border-inline-start: none;
		}

		&:hover {
			color: var(--nimble-ui-ink);
		}

		&--shown {
			background: var(--nimble-ui-soft);
			box-shadow: inset 0 -2px 0 var(--nimble-ui-highlight);
			color: var(--nimble-ui-ink);
		}

		&__tick {
			margin-inline-start: 4px;
			font-size: 0.688rem;
			color: var(--nimble-ui-highlight);
		}

		&__count {
			margin-inline-start: 2px;
			font-size: 0.688rem;
			font-weight: 400;
			color: var(--nimble-ui-ink-dim);
		}
	}
</style>
