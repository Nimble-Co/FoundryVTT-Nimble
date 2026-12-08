<!--
@component
The Transform window: the actor, the creature that it turns into, what changes, and under Advanced the Numbers, the
HP of the Form, the features, spells and items that stay, the Look, and what stays at the end.
-->
<script lang="ts">
	import type { ActorTransformDialogProps } from '#types/components/ActorTransformDialog.d.ts';
	import localize from '#utils/localize.js';
	import { ACTOR_TRANSFORM } from '#utils/actorTransformation/actorTransformControls.js';
	import ActorTransformSettingsParts from '#view/components/actorTransformation/ActorTransformSettingsParts.svelte';
	import RollWindow from './components/RollWindow.svelte';
	import ActorTransformPresets from '#view/components/actorTransformation/ActorTransformPresets.svelte';
	import { createActorTransformDialogState } from './actorTransformDialogState.svelte.js';

	let { actor, creature, dialog }: ActorTransformDialogProps = $props();

	const TEXT = 'NIMBLE.transformation';
	const view = createActorTransformDialogState(() => ({ actor, creature, dialog }));
	let dragOver = $state(false);
</script>

{#snippet portrait({ name, img, info }: { name: string; img?: string; info: string })}
	<img src={img} alt="" />
	<span class="who"><b>{name}</b><small>{info}</small></span>
{/snippet}

<RollWindow
	title={view.title}
	img={view.actor.img}
	icon={ACTOR_TRANSFORM.icon}
	rollLabel={localize(ACTOR_TRANSFORM.label)}
	rollIcon={ACTOR_TRANSFORM.icon}
	rollDisabledReason={view.disabledReason}
	onroll={view.transform}
	oncancel={view.cancel}
>
	<div class="turn">
		<div class="own">{@render portrait(view.actor)}</div>
		<i class="arrow fa-solid fa-arrow-right"></i>
		<div
			class="box"
			class:empty={!view.creature}
			class:over={dragOver}
			role="group"
			aria-label={view.creature?.name ?? localize(`${TEXT}.dragHere`)}
			ondragover={(event) => {
				event.preventDefault();
				dragOver = true;
			}}
			ondragleave={() => {
				dragOver = false;
			}}
			ondrop={(event) => {
				dragOver = false;
				void view.drop(event);
			}}
		>
			{#if view.creature}
				{@render portrait(view.creature)}
				<button
					type="button"
					class="nimble-u-reset-button remove"
					aria-label={localize(`${TEXT}.removeCreature`, { name: view.creature.name })}
					data-tooltip={localize(`${TEXT}.removeCreature`, { name: view.creature.name })}
					onclick={view.clear}><i class="fa-solid fa-xmark"></i></button
				>
			{:else}
				<i class="fa-solid fa-arrow-down-to-bracket"></i>{localize(`${TEXT}.dragHere`)}
			{/if}
		</div>
	</div>

	{#if view.advanced}
		<div class="preset-line">
			<p class="preset">
				{localize(`${TEXT}.preset`)}
				<b>{view.presetName}</b>
			</p>
			{#if view.canSavePreset}
				<button
					type="button"
					class="nimble-u-reset-button save"
					onclick={() => void view.savePreset()}
				>
					<i class="fa-solid fa-floppy-disk"></i>{localize(`${TEXT}.presets.saveAsPreset`)}
				</button>
			{/if}
		</div>
	{:else}
		<ActorTransformPresets
			presets={view.presets}
			summary={view.summary}
			note={view.parts.heroCreatureNote}
			onchoose={view.choosePreset}
			ondelete={(id) => void view.deletePreset(id)}
		/>
	{/if}

	<button
		type="button"
		class="nimble-u-reset-button advanced"
		aria-expanded={view.advanced}
		onclick={view.toggleAdvanced}
	>
		<i class="fa-solid fa-chevron-{view.advanced ? 'down' : 'right'}"></i>
		{localize(`${TEXT}.advanced`)}
	</button>

	{#if view.advanced}
		<ActorTransformSettingsParts parts={view.parts} controls={view} />
	{/if}
</RollWindow>

<style>
	.turn {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto minmax(0, 1.2fr);
		align-items: center;
		gap: 8px;
	}
	.own,
	.box {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		padding: 5px 0 5px 5px;
	}
	.box {
		min-height: 54px;
		border: 1px solid var(--nimble-ui-ring);
		border-radius: 4px;
	}
	.box.empty {
		justify-content: center;
		padding-right: 5px;
		border-style: dashed;
		font-size: 0.812rem;
		font-weight: 600;
		color: var(--nimble-ui-ink-muted);
	}
	.box.over {
		border-color: var(--nimble-ui-highlight);
		background: var(--nimble-ui-hover);
	}
	img {
		flex: none;
		width: 42px;
		height: 42px;
		border: 0;
		border-radius: 4px;
		object-fit: cover;
		object-position: top;
	}
	.arrow {
		font-size: 0.812rem;
		color: var(--nimble-ui-ink-dim);
	}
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
	.turn b {
		font-size: 0.906rem;
	}
	small {
		font-size: 0.781rem;
		font-weight: 500;
		line-height: 1.3;
		color: var(--nimble-ui-ink-muted);
	}
	.remove {
		flex: none;
		width: 24px;
		height: 24px;
		margin: 0 4px 0 -4px;
		border-radius: 4px;
		color: var(--nimble-ui-ink-dim);
	}
	.remove:hover {
		color: var(--nimble-ui-ink);
		background: var(--nimble-ui-hover);
	}
	.save:hover {
		background: var(--nimble-ui-hover);
	}
	.preset-line {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 8px;
	}
	.save {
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
	.preset {
		margin: 0;
		font-size: 0.812rem;
	}
	.advanced {
		display: flex;
		align-items: center;
		align-self: flex-start;
		gap: 8px;
		min-height: 28px;
		padding: 0 4px;
		border-radius: 4px;
		font-size: 0.781rem;
		font-weight: 700;
		color: var(--nimble-ui-ink);
	}
	.advanced:hover {
		background: var(--nimble-ui-hover);
	}
	.advanced i {
		width: 10px;
		font-size: 0.688rem;
		color: var(--nimble-ui-ink-dim);
	}
</style>
