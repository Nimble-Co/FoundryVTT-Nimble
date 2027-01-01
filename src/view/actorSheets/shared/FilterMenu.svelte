<!--
@component
A button that names the option that is on, and opens a menu of the options. `filtered` highlights the button.
A long name is cut on the button and whole in the menu.
A choice, Escape, Shift+Tab, a pointer down outside, or moving the focus away closes the menu.
-->
<script lang="ts">
	import type { FilterMenuProps } from '#types/components/actorSheets/FilterMenu.d.ts';
	import { filterMenuControls } from './filterMenuControls.svelte.ts';

	let { options, value, label, prefix, filtered, onchange }: FilterMenuProps = $props();

	let root: HTMLDivElement | undefined = $state();
	let menu: HTMLDivElement | undefined = $state();

	const c = filterMenuControls(
		() => ({ options, value, label, prefix, filtered, onchange }),
		() => root,
		() => menu,
	);
</script>

<div
	class="filter"
	role="presentation"
	bind:this={root}
	onkeydown={c.onkeydown}
	onfocusout={c.onfocusout}
>
	<button
		type="button"
		class="nimble-u-reset-button button"
		class:filtered
		aria-haspopup="menu"
		aria-expanded={c.open}
		onclick={c.toggle}
	>
		<i class="fa-solid fa-filter"></i>
		<span class="prefix">{prefix}</span>
		<span class="name">{options.find((option) => option.value === value)?.label}</span>
		<i class="fa-solid fa-chevron-down"></i>
	</button>
	{#if c.open}
		<div class="menu" role="menu" aria-label={label} bind:this={menu}>
			{#each options as option (option.value)}
				<button
					type="button"
					class="nimble-u-reset-button"
					role="menuitemradio"
					aria-checked={option.value === value}
					tabindex="-1"
					onclick={() => c.choose(option.value)}
				>
					<i class="fa-solid fa-check"></i>{option.label}
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.filter {
		position: relative;
		min-width: 0;
	}
	.button {
		display: flex;
		align-items: center;
		gap: 6px;
		max-width: 100%;
		height: 28px;
		padding: 0 10px;
		border: 1px solid var(--nimble-ui-ring);
		border-radius: 4px;
		font: 700 0.75rem/1.2 var(--nimble-primary-font);
		color: var(--nimble-ui-ink);
		white-space: nowrap;
	}
	.button:hover,
	.button:focus-visible,
	.button[aria-expanded='true'],
	.filtered {
		border-color: var(--nimble-ui-highlight);
		background: var(--nimble-ui-hover);
		outline: none;
	}
	.filtered:focus-visible {
		outline: 2px solid var(--nimble-ui-highlight);
		outline-offset: 2px;
	}
	.button i {
		font-size: 0.688rem;
	}
	.prefix {
		font-weight: 600;
		color: var(--nimble-ui-ink-muted);
	}
	.name {
		max-width: 11rem;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.menu {
		position: absolute;
		top: 100%;
		left: 0;
		z-index: 4;
		min-width: 11rem;
		margin-top: 4px;
		padding: 4px;
		border: 1px solid var(--nimble-ui-line);
		border-radius: 4px;
		background: var(--nimble-ui-raised);
		box-shadow: 0 8px 24px rgb(0 0 0 / 28%);
	}
	.menu button {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		padding: 6px 8px;
		border-radius: 3px;
		font: 600 0.75rem/1.2 var(--nimble-primary-font);
		color: var(--nimble-ui-ink);
		text-align: left;
		overflow-wrap: anywhere;
	}
	.menu button:hover,
	.menu button:focus-visible {
		background: var(--nimble-ui-hover);
		outline: none;
	}
	.menu i {
		font-size: 0.688rem;
		visibility: hidden;
	}
	.menu button[aria-checked='true'] {
		color: var(--nimble-ui-highlight);
	}
	.menu button[aria-checked='true'] i {
		visibility: visible;
	}
</style>
