<!--
@component
The Transform window, built from the parts of the sheet. The rail shows the actor as the Form will have it, with
Transform and Cancel. Beside it are the presets, and under Advanced a row for each part of the settings: the row
says what the part does now and opens in place, one at a time. In a narrow window the rail is a band on top and the
buttons go to the foot.
-->
<script lang="ts">
	import type { ActorTransformDialogProps } from '#types/components/ActorTransformDialog.d.ts';
	import localize from '#utils/localize.js';
	import { ACTOR_TRANSFORM } from '#utils/actorTransformation/actorTransformControls.js';
	import Button from '#view/actorSheets/parts/Button.svelte';
	import GroupHeading from '#view/actorSheets/parts/GroupHeading.svelte';
	import ActorTransformPresetRows from '#view/components/actorTransformation/ActorTransformPresetRows.svelte';
	import ActorTransformRail from '#view/components/actorTransformation/ActorTransformRail.svelte';
	import ActorTransformSettingsParts from '#view/components/actorTransformation/ActorTransformSettingsParts.svelte';
	import { createActorTransformDialogState } from './actorTransformDialogState.svelte.js';

	let { actor, creature, dialog }: ActorTransformDialogProps = $props();

	const TEXT = 'NIMBLE.transformation';
	const view = createActorTransformDialogState(() => ({ actor, creature, dialog }));
	const transformLabel = localize(ACTOR_TRANSFORM.label);
	const uid = $props.id();

	let root: HTMLDivElement | undefined = $state();

	$effect(() => {
		const buttons = root?.querySelectorAll<HTMLElement>('[data-autofocus]') ?? [];
		[...buttons].find((button) => button.offsetParent !== null)?.focus();
	});
</script>

<div bind:this={root} class="transform-window">
	<div class="layout">
		<ActorTransformRail
			result={view.result}
			actor={view.actor}
			creatureName={view.creature?.name ?? null}
			note={view.parts.heroCreatureNote}
			{transformLabel}
			transformIcon={ACTOR_TRANSFORM.icon}
			disabledReason={view.disabledReason}
			ondrop={(event) => void view.drop(event)}
			onclear={view.clear}
			ontransform={view.transform}
			oncancel={view.cancel}
		/>
		<div class="main">
			<h1 class="title">{view.title}</h1>
			<div class="scroll">
				<GroupHeading label={localize(`${TEXT}.whatChanges`)} flush />
				<ActorTransformPresetRows
					presets={view.presets}
					onchoose={view.choosePreset}
					ondelete={(id) => void view.deletePreset(id)}
					onsave={view.canSavePreset ? () => void view.savePreset() : undefined}
				/>
				{#if view.advancedRows.length}
					<div class="advanced">
						<GroupHeading label={localize(`${TEXT}.advanced`)} flush />
						{#each view.advancedRows as { part, label, summary } (part)}
							{@const open = view.openRow === part}
							<button
								type="button"
								class="nimble-u-reset-button part"
								aria-expanded={open}
								aria-controls={open ? `${uid}-${part}` : undefined}
								onclick={() => view.toggleRow(part)}
							>
								<i class="fa-solid fa-chevron-down" class:open></i>
								<span class="text"><b>{label}</b><small>{summary}</small></span>
							</button>
							{#if open}
								<div class="inside" id="{uid}-{part}" role="group" aria-label={label}>
									<ActorTransformSettingsParts parts={view.parts} controls={view} only={part} />
								</div>
							{/if}
						{/each}
					</div>
				{/if}
			</div>
			<div class="foot">
				<Button
					label={localize('NIMBLE.rollWindow.cancel')}
					tooltip={localize('NIMBLE.rollWindow.cancelHint')}
					onclick={view.cancel}
				/>
				<Button
					variant="primary"
					icon={ACTOR_TRANSFORM.icon}
					label={transformLabel}
					autofocus
					disabled={!!view.disabledReason}
					tooltip={view.disabledReason || undefined}
					onclick={view.transform}
				/>
			</div>
		</div>
	</div>
</div>

<style>
	.transform-window {
		container: transform-window / inline-size;
		height: 100%;
		min-height: 0;
		font-family: var(--nimble-primary-font);
		color: var(--nimble-ui-ink);
	}
	.layout {
		display: flex;
		height: 100%;
		min-height: 0;
	}
	.main {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	/* The Foundry header lies over this line, so a drag on the title moves the window. */
	.title {
		flex: none;
		display: flex;
		align-items: center;
		height: 44px;
		margin: 0;
		padding: 0 var(--nimble-window-controls, 44px) 0 14px;
		border: 0;
		overflow: hidden;
		font-family: var(--nimble-primary-font);
		font-size: 1.062rem;
		letter-spacing: 0;
		text-transform: none;
		font-weight: 700;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--nimble-ui-ink);
	}
	.scroll {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		scrollbar-gutter: stable;
		scrollbar-width: thin;
		scrollbar-color: var(--nimble-ui-ring) transparent;
		padding: 0 10px 14px 14px;
	}
	.advanced {
		margin-top: 14px;
	}
	.part {
		display: flex;
		align-items: center;
		gap: 8px;
		width: calc(100% + 16px);
		min-height: 40px;
		margin: 0 -8px;
		padding: 3px 8px;
		border-radius: 4px;
		text-align: left;
		color: var(--nimble-ui-ink);
	}
	.part:hover {
		background: var(--nimble-ui-hover);
	}
	.part:focus-visible {
		outline: 2px solid var(--nimble-ui-focus);
		outline-offset: -2px;
	}
	.part i {
		flex: none;
		width: 14px;
		font-size: 0.688rem;
		color: var(--nimble-ui-ink-dim);
		transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	.part i.open {
		transform: rotate(180deg);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}
	.text b {
		font-size: 0.875rem;
		font-weight: 700;
		line-height: 1.2;
	}
	.text small {
		overflow: hidden;
		font-size: 0.75rem;
		font-weight: 500;
		line-height: 1.3;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--nimble-ui-ink-muted);
	}
	.inside {
		display: flex;
		flex-direction: column;
		gap: 11px;
		padding: 4px 0 12px 22px;
	}
	.foot {
		display: none;
	}

	@media (prefers-reduced-motion: reduce) {
		.part i {
			transition: none;
		}
	}

	@container transform-window (width < 560px) {
		.layout {
			flex-direction: column;
		}
		.title {
			display: none;
		}
		.scroll {
			padding-top: 10px;
		}
		.foot {
			flex: none;
			display: flex;
			gap: 6px;
			padding: 10px 12px;
			border-top: 1px solid var(--nimble-ui-line);
		}
		.foot :global(.btn.secondary) {
			height: 34px;
			padding: 0 14px;
		}
		.foot :global(.btn.primary) {
			flex: 1;
		}
	}
</style>
