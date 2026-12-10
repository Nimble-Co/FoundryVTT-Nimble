<!--
@component
The presets of the Transform window as sheet rows: a tile, the name and its text, and a round mark on the chosen one.
A preset that a GM saved has a delete button. Custom shows only while the settings agree with no preset, with
Save as preset for a GM.
-->
<script lang="ts">
	import type { ActorTransformPresetRowsProps } from '#types/components/ActorTransformDialog.d.ts';
	import localize from '#utils/localize.js';
	import Button from '#view/actorSheets/parts/Button.svelte';
	import type { ShippedActorTransformPreset } from '../../../models/activeEffect/nimbleEffectChoices.js';

	let { presets, onchoose, ondelete, onsave }: ActorTransformPresetRowsProps = $props();

	const TEXT = 'NIMBLE.transformation';
	const ICONS: Record<ShippedActorTransformPreset | 'custom', string> = {
		lookOnly: 'fa-solid fa-eye',
		extraAbilities: 'fa-solid fa-plus',
		keepHpAndArmor: 'fa-solid fa-shield-halved',
		fullCreature: 'fa-solid fa-paw',
		custom: 'fa-solid fa-sliders',
	};
	const SAVED_ICON = 'fa-solid fa-bookmark';
	const uid = $props.id();
</script>

<div class="presets" role="radiogroup" aria-label={localize(`${TEXT}.whatChanges`)}>
	{#each presets as { id, name, description, checked, deletable } (id)}
		<div class="row" class:on={checked}>
			<label class="pick">
				<input
					class="radio"
					type="radio"
					name="{uid}-preset"
					value={id}
					{checked}
					onchange={() => onchoose(id)}
				/>
				<span class="tile"><i class={ICONS[id as keyof typeof ICONS] ?? SAVED_ICON}></i></span>
				<span class="text"><b>{name}</b><small>{description}</small></span>
			</label>
			{#if id === 'custom' && onsave}
				<Button
					size="sm"
					icon="fa-solid fa-floppy-disk"
					label={localize(`${TEXT}.presets.saveAsPreset`)}
					onclick={onsave}
				/>
			{/if}
			{#if deletable}
				<button
					type="button"
					class="nimble-u-reset-button delete"
					aria-label={localize(`${TEXT}.presets.delete`, { name })}
					data-tooltip={localize(`${TEXT}.presets.delete`, { name })}
					onclick={() => ondelete?.(id)}><i class="fa-solid fa-trash"></i></button
				>
			{/if}
			<span class="mark" aria-hidden="true"></span>
		</div>
	{/each}
</div>

<style>
	.presets {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0 -8px;
		padding-right: 8px;
		border-radius: 4px;
	}
	.row:hover {
		background: var(--nimble-ui-hover);
	}
	.row.on {
		background: var(--nimble-ui-own-background);
	}
	.row:has(input:focus-visible) {
		outline: 2px solid var(--nimble-ui-focus);
		outline-offset: -2px;
	}
	.pick {
		position: relative;
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 44px;
		padding: 5px 0 5px 8px;
		cursor: pointer;
	}
	/* The round mark at the end of the row shows the choice; the radio stays for the keyboard. */
	.radio {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: 0;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.tile {
		flex: none;
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: 4px;
		background: var(--nimble-ui-well);
		font-size: 0.875rem;
		color: var(--nimble-ui-ink-dim);
	}
	.text {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}
	b {
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.2;
		color: var(--nimble-ui-ink);
	}
	small {
		font-size: 0.75rem;
		font-weight: 500;
		line-height: 1.3;
		color: var(--nimble-ui-ink-muted);
	}
	.on b,
	.on .tile {
		color: var(--nimble-ui-own);
	}
	.mark {
		flex: none;
		position: relative;
		width: 18px;
		height: 18px;
		border: 1px solid var(--nimble-ui-ring);
		border-radius: 50%;
		pointer-events: none;
	}
	.on .mark {
		border-color: var(--nimble-ui-own);
	}
	.on .mark::after {
		content: '';
		position: absolute;
		inset: 4px;
		border-radius: 50%;
		background: var(--nimble-ui-own);
	}
	.delete {
		flex: none;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 4px;
		font-size: 0.75rem;
		color: var(--nimble-ui-ink-dim);
	}
	.delete:hover {
		color: var(--nimble-ui-ink);
		background: var(--nimble-ui-hover);
	}
</style>
