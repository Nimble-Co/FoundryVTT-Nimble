<!--
@component
The chosen preset of the Form tab under Advanced, and a Change button that opens a menu of the other presets. A
pointer down outside the menu, or Escape, closes it.
-->
<script lang="ts">
	import type { ActorTransformPresetMenuProps } from '#types/components/EffectSheet.d.ts';
	import localize from '#utils/localize.js';

	let { name, presets, onchoose }: ActorTransformPresetMenuProps = $props();

	const TEXT = 'NIMBLE.transformation';
	const TAB = `${TEXT}.formTab`;
	let open = $state(false);
	let line: HTMLDivElement | undefined = $state();
	let changeButton: HTMLButtonElement | undefined = $state();

	$effect(() => {
		if (!open) return;
		const closeFrom = (event: Event) => {
			if (event.target instanceof Node && line?.contains(event.target)) return;
			open = false;
		};
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			changeButton?.focus();
			open = false;
		};
		document.addEventListener('pointerdown', closeFrom, true);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('pointerdown', closeFrom, true);
			document.removeEventListener('keydown', onKey);
		};
	});

	function choose(id: string) {
		open = false;
		onchoose(id);
	}
</script>

<div class="preset-line" bind:this={line}>
	<p class="preset">
		{localize(`${TEXT}.preset`)}
		<b>{name}</b>
	</p>
	<button
		type="button"
		class="nimble-u-reset-button change"
		aria-label={localize(`${TAB}.changePreset`)}
		aria-haspopup="menu"
		aria-expanded={open}
		bind:this={changeButton}
		onclick={() => (open = !open)}
	>
		{localize(`${TAB}.change`)}<i class="fa-solid fa-chevron-down"></i>
	</button>
	{#if open}
		<div class="menu" role="menu" aria-label={localize(`${TAB}.changePreset`)}>
			{#each presets.filter(({ id }) => id !== 'custom') as { id, name: presetName, checked } (id)}
				<button
					type="button"
					class="nimble-u-reset-button"
					role="menuitemradio"
					aria-checked={checked}
					onclick={() => choose(id)}
				>
					{presetName}
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.preset-line {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 8px;
	}
	.preset {
		margin: 0;
		font-size: 0.812rem;
	}
	.change {
		display: flex;
		align-items: center;
		gap: 6px;
		min-height: 28px;
		padding: 0 8px;
		border: 1px solid var(--nimble-ui-ring);
		border-radius: 4px;
		font-size: 0.781rem;
		font-weight: 600;
		color: var(--nimble-ui-ink);
	}
	.change:hover,
	.change[aria-expanded='true'] {
		background: var(--nimble-ui-hover);
	}
	.change i {
		font-size: 0.688rem;
		color: var(--nimble-ui-ink-dim);
	}
	.menu {
		position: absolute;
		top: 100%;
		right: 0;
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
		display: block;
		width: 100%;
		padding: 6px 8px;
		border-radius: 3px;
		font: 600 0.75rem/1.2 var(--nimble-primary-font);
		color: var(--nimble-ui-ink);
		text-align: left;
		white-space: nowrap;
	}
	.menu button:hover,
	.menu button:focus-visible {
		background: var(--nimble-ui-hover);
		outline: none;
	}
	.menu button[aria-checked='true'] {
		color: var(--nimble-ui-highlight);
	}
</style>
