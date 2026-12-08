<!--
@component
The presets of the Transform window, with a delete button on each preset that a GM saved, and the summary of the
result. A note says why some settings do nothing.
-->
<script lang="ts">
	import type { ActorTransformPresetsProps } from '#types/components/ActorTransformDialog.d.ts';
	import localize from '#utils/localize.js';
	import GroupHeading from '#view/actorSheets/parts/GroupHeading.svelte';

	let { presets, summary, note, onchoose, ondelete }: ActorTransformPresetsProps = $props();

	const TEXT = 'NIMBLE.transformation';
	const uid = $props.id();
</script>

<div role="radiogroup" aria-label={localize(`${TEXT}.whatChanges`)}>
	<GroupHeading label={localize(`${TEXT}.whatChanges`)} flush />
	{#each presets as { id, name, description, checked, deletable } (id)}
		<div class="preset-row">
			<label class="choice">
				<input
					type="radio"
					name="{uid}-preset"
					value={id}
					{checked}
					onchange={() => onchoose(id)}
				/>
				<span class="who">
					<b>{name}</b>
					<small>{description}</small>
				</span>
			</label>
			{#if deletable}
				<button
					type="button"
					class="nimble-u-reset-button delete"
					aria-label={localize(`${TEXT}.presets.delete`, { name })}
					data-tooltip={localize(`${TEXT}.presets.delete`, { name })}
					onclick={() => ondelete?.(id)}><i class="fa-solid fa-trash"></i></button
				>
			{/if}
		</div>
	{/each}
</div>
{#if summary}
	<div>
		<GroupHeading label={summary.heading} flush />
		<p class="summary">
			{#each summary.lines as { label, value } (label)}
				<span><span class="label">{label}</span> <span class="value">{value}</span></span>
			{/each}
		</p>
		{#if note}
			<p class="note">{note}</p>
		{/if}
	</div>
{/if}

<style>
	.who {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		overflow-wrap: anywhere;
	}
	b {
		font-weight: 700;
		line-height: 1.2;
	}
	small {
		font-size: 0.781rem;
		font-weight: 500;
		line-height: 1.3;
		color: var(--nimble-ui-ink-muted);
	}
	.note {
		margin: 4px 0 0;
		font-size: 0.812rem;
		font-weight: 500;
		line-height: 1.4;
		color: var(--nimble-ui-ink-muted);
	}
	.preset-row {
		display: flex;
		align-items: flex-start;
		gap: 4px;
	}
	.choice {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: flex-start;
		gap: 8px;
		padding: 6px;
		border-radius: 4px;
		font-size: 0.844rem;
		color: var(--nimble-ui-ink);
		cursor: pointer;
	}
	.choice:hover {
		background: var(--nimble-ui-hover);
	}
	.choice:has(input:checked) {
		background: color-mix(in srgb, var(--nimble-crimson) 15%, transparent);
	}
	.choice input[type='radio'] {
		appearance: none;
		flex: none;
		display: grid;
		place-items: center;
		width: 13px;
		height: 13px;
		margin: 1px 0 0;
		border: 0;
		border-radius: 50%;
		background: transparent;
		box-shadow: inset 0 0 0 1.5px var(--nimble-ui-ink-dim);
	}
	.choice input[type='radio']:checked {
		background: var(--nimble-crimson);
		box-shadow: none;
	}
	.choice input[type='radio']:focus-visible {
		outline: 2px solid var(--nimble-crimson);
		outline-offset: 2px;
	}
	.choice input[type='radio']::before {
		content: none;
	}
	.choice input[type='radio']::after {
		content: '';
		position: static;
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background: var(--nimble-ui-fill-ink);
		opacity: 0;
	}
	.choice input[type='radio']:checked::after {
		opacity: 1;
	}
	.delete {
		flex: none;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		margin-top: 4px;
		border-radius: 4px;
		font-size: 0.75rem;
		color: var(--nimble-ui-ink-dim);
	}
	.delete:hover {
		background: var(--nimble-ui-hover);
	}
	.summary {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 14px;
		margin: 0;
		padding: 6px 8px;
		border-radius: 4px;
		background: var(--nimble-ui-hover);
		font-size: 0.812rem;
	}
	.summary > span {
		display: flex;
		gap: 4px;
	}
	.summary .label {
		font-weight: 500;
		color: var(--nimble-ui-ink-dim);
	}
	.summary .value {
		font-weight: 700;
		color: var(--nimble-ui-ink);
	}
</style>
