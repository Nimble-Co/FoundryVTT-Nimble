<script lang="ts">
	import type { UseMeterProps } from '#types/components/UseMeter.d.ts';
	import localize from '#utils/localize.js';

	let { uses, label = '', expanded = false }: UseMeterProps = $props();
	const unit = $derived(uses?.unit ?? 'use');
	const size = $derived(
		uses?.remaining === 1 && uses.max === 1 ? 'single' : expanded ? 'long' : 'short',
	);
</script>

<span class="meter" data-unit={unit}>
	{#if label}<span>{label}</span>{/if}
	{#if !uses}
		{localize('NIMBLE.summons.unknown')}
	{:else}
		{#if uses.max > 0 && uses.max <= 12}
			<span class="segments" aria-hidden="true">
				{#each Array(uses.max) as _, i (i)}
					<span class:filled={i < uses.remaining}></span>
				{/each}
			</span>
		{/if}
		{localize('NIMBLE.summons.meter.' + unit + '.' + size, {
			remaining: String(uses.remaining),
			max: String(uses.max),
		})}
	{/if}
</span>

<style lang="scss">
	.meter {
		--meter-color: var(--nimble-ui-ink);
		color: var(--meter-color);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 3px 7px;
		font: 700 0.8125rem/1.25 var(--nimble-primary-font);
		font-variant-numeric: tabular-nums;
	}
	[data-unit='heal'] {
		--meter-color: var(--nimble-spell-healing-color);
	}
	[data-unit='attack'] {
		--meter-color: var(--nimble-spell-damage-color);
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
		background: var(--meter-color);
		border-color: transparent;
	}
</style>
