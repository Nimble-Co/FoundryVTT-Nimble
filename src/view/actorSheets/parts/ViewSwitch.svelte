<!--
@component
A switch between a few options: one is on. One line is 28 px high, like Expand all.
With `wrap`, the options that do not fit go on the next line.
-->
<script lang="ts">
	import type { ViewSwitchProps } from '#types/components/actorSheets/ViewSwitch.d.ts';

	let { options, value = $bindable(), label, wrap = false, onchange }: ViewSwitchProps = $props();
	const on = $derived(value ?? options[0]?.value);

	function pick(v: string) {
		if (v === on) return;
		value = v;
		onchange?.(v);
	}
</script>

<div class="sw" class:wrap role="group" aria-label={label}>
	{#each options as o (o.value)}
		<button
			type="button"
			class="nimble-u-reset-button"
			aria-pressed={o.value === on}
			onclick={() => pick(o.value)}><span>{o.label}</span></button
		>
	{/each}
</div>

<style>
	.sw {
		display: inline-flex;
		flex: none;
		gap: 2px;
		max-width: 100%;
		height: 28px;
		padding: 2px;
		border: 1px solid var(--nimble-ui-ring);
		border-radius: 4px;
	}
	.wrap {
		flex: 0 1 auto;
		flex-wrap: wrap;
		min-width: 0;
		height: auto;
	}
	button {
		display: flex;
		align-items: center;
		min-width: 0;
		padding: 0 8px;
		border-radius: 2px;
		font-size: 0.75rem;
		font-weight: 700;
		color: var(--nimble-ui-ink-muted);
		white-space: nowrap;
		transition:
			color 0.14s cubic-bezier(0.2, 0.8, 0.2, 1),
			background-color 0.14s cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.wrap button {
		height: 22px;
		max-width: 100%;
	}
	span {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	button:hover {
		color: var(--nimble-ui-ink);
		background: var(--nimble-ui-hover);
	}
	button[aria-pressed='true'] {
		color: var(--nimble-ui-highlight);
		background: var(--nimble-ui-hover);
		box-shadow: inset 0 0 0 1px var(--nimble-ui-highlight);
	}
</style>
