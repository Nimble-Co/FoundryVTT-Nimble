<!--
@component
The header of the narrow character sheet (below 560 px): the portrait tile, who the hero is, the vital numbers, armor and
speed, then Initiative with the rests and the rare actions as icons, and the turn. The top right stays free for the window
controls and the Inspiration seal. It stays dark in both themes.
-->
<script lang="ts">
	import type { HeroHeaderProps } from '#types/components/actorSheets/HeroHeader.d.ts';
	import EditZone from '../../parts/EditZone.svelte';
	import SheetPortrait from '../../shared/SheetPortrait.svelte';
	import HeroHitPoints from './HeroHitPoints.svelte';
	import HeroInitiative from './HeroInitiative.svelte';
	import HeroInspirationSeal from './HeroInspirationSeal.svelte';
	import HeroRareActions from './HeroRareActions.svelte';
	import HeroStats from './HeroStats.svelte';
	import HeroTurnBox from './HeroTurnBox.svelte';

	let { view, ui, perform }: HeroHeaderProps = $props();

	const editing = $derived(ui.editing);
</script>

<header class="nimble-chrome header" class:editing aria-label={view.text.label}>
	<HeroInspirationSeal inspiration={view.inspiration} {perform} />
	<div class="portrait">
		<SheetPortrait {view} form="header" />
		{#if editing}
			<button
				type="button"
				class="nimble-u-reset-button change"
				aria-label={view.text.changePortrait}
				data-tooltip={view.text.changePortrait}
				onclick={(event) => perform({ kind: 'changePortrait', skipTokenizer: event.shiftKey })}
			>
				<i class="fa-solid fa-image"></i>
			</button>
		{/if}
	</div>
	<div class="column">
		<div class="who">
			{#if editing}
				<input
					class="name-field"
					type="text"
					value={view.name}
					aria-label={view.text.name}
					onchange={(event) => perform({ kind: 'rename', name: event.currentTarget.value })}
				/>
			{:else}
				<h2>{view.name}</h2>
			{/if}
			<span class="meta">
				<span data-tooltip={view.metaHint}>{view.meta}</span>
				{#if editing}
					<EditZone
						inline
						short={view.text.metaShort}
						label={view.text.metaLabel}
						onclick={() => perform({ kind: 'configure', target: 'metadata' })}
					/>
				{/if}
			</span>
		</div>
		<HeroHitPoints {view} {editing} {perform} compact />
		<HeroStats {view} {editing} {perform} />
	</div>
	<div class="act">
		<HeroInitiative initiative={view.initiative} {editing} {perform} />
		<span class="buttons">
			{#if view.rests}
				{#each view.rests as rest (rest.label)}
					<button
						type="button"
						class="nimble-u-reset-button icon"
						aria-label={rest.label}
						data-tooltip={rest.label}
						disabled={editing}
						onclick={() => perform(rest.intent)}
					>
						<i class={rest.icon}></i>
					</button>
				{/each}
			{/if}
			<HeroRareActions {view} {ui} {perform} compact />
		</span>
	</div>
	{#if view.turn}<div class="turn">
			<HeroTurnBox turn={view.turn} {ui} {perform} compact />
		</div>{/if}
</header>

<style>
	.header {
		position: relative;
		flex-shrink: 0;
		display: grid;
		grid-template-columns: 120px minmax(0, 1fr);
		gap: 8px 10px;
		padding: 9px 10px;
		background: var(--nimble-ui-chrome);
		border-bottom: 1px solid var(--nimble-ui-line);
		--seal-right: calc(var(--nimble-sheet-controls, 0px) + 8px);
	}
	.portrait {
		position: relative;
		min-height: 88px;
		overflow: hidden;
		border-radius: 4px;
	}
	.portrait::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		box-shadow: inset 0 0 0 1px var(--nimble-ui-ring);
		pointer-events: none;
	}
	.change {
		position: absolute;
		left: 5px;
		bottom: 5px;
		z-index: 1;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 4px;
		background: var(--nimble-ui-scrim);
		font-size: 0.75rem;
		color: var(--nimble-ui-fill-ink);
	}
	.change:hover {
		background: var(--nimble-ui-scrim-strong);
	}
	.column {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.editing .column {
		gap: 18px;
	}
	.who {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 2px 7px;
		padding-right: calc(var(--nimble-sheet-controls, 58px) + 34px);
	}
	.editing .who {
		column-gap: 15px;
	}
	h2 {
		margin: 0;
		border: none;
		font-size: 1.062rem;
		font-weight: 900;
		line-height: 1.1;
		color: var(--nimble-ui-highlight);
	}
	.name-field {
		all: unset;
		box-sizing: border-box;
		flex: 0 1 150px;
		min-width: 0;
		border-bottom: 1px dashed var(--nimble-ui-ring);
		font-size: 1.062rem;
		font-weight: 900;
		color: var(--nimble-ui-highlight);
		cursor: text;
	}
	.name-field:focus {
		background: var(--nimble-ui-well);
	}
	.meta {
		position: relative;
		display: inline-flex;
		align-items: center;
		font-size: 0.729rem;
		color: var(--nimble-ui-ink-muted);
	}
	.act,
	.turn {
		grid-column: 1 / -1;
	}
	.act {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: 5px;
	}
	.buttons {
		display: flex;
		gap: 4px;
	}
	.icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 28px;
		height: 28px;
		border: 1px solid var(--nimble-ui-ring);
		border-radius: 4px;
		font-size: 0.688rem;
		color: var(--nimble-ui-ink);
	}
	.icon:hover {
		border-color: var(--nimble-ui-highlight);
	}
	.icon:disabled {
		opacity: 0.4;
		pointer-events: none;
	}
</style>
