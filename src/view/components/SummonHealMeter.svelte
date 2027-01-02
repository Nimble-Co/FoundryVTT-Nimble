<script lang="ts">
	import type { SummonHealMeterProps } from '#types/components/SummonHealMeter.d.ts';
	import localize from '#utils/localize.js';

	let { heals, expanded = false }: SummonHealMeterProps = $props();
</script>

<span class="heals" class:last={heals?.remaining === 1}>
	{#if !heals}
		{localize('NIMBLE.summons.heals.unknown')}
	{:else}
		{#if heals.max <= 9}
			<span class="segments" aria-hidden="true">
				{#each Array(heals.max) as _, i (i)}
					<span class:filled={i < heals.remaining}></span>
				{/each}
			</span>
		{/if}
		{#if heals.max === 1}
			{localize('NIMBLE.summons.heals.single')}
		{:else}
			{localize(expanded ? 'NIMBLE.summons.heals.long' : 'NIMBLE.summons.heals.short', {
				remaining: String(heals.remaining),
				max: String(heals.max),
			})}
		{/if}
	{/if}
</span>

<style lang="scss">
	.heals {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 3px 7px;
		font: 700 0.8125rem/1.25 var(--nimble-primary-font);
		font-variant-numeric: tabular-nums;
		color: var(--nimble-ui-ink);
	}
	.last {
		color: var(--nimble-ui-warn);
	}
	.segments {
		display: flex;
		gap: 3px;
		width: 66px;
	}
	.segments span {
		flex: 1;
		height: 8px;
		border-radius: 2px;
		border: 1px solid var(--nimble-ui-edge);
		background: var(--nimble-ui-well);
	}
	.segments .filled {
		background: var(--nimble-ui-action);
		border-color: transparent;
	}
	.last .filled {
		background: var(--nimble-ui-warn);
	}
</style>
