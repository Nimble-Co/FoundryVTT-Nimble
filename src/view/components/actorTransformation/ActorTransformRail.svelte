<!--
@component
The rail of the Transform window: the actor as the Form will have it, as the sheet rail shows an actor. The creature's
art with the name, HP and Armor plates, Speeds and size, saves, the abilities and the Unusable count, then Transform
and Cancel. Before there is a creature, the art is the box to drag one into, and the rail shows the actor as it is.
The rail stays dark in both themes (`nimble-chrome`).
-->
<script lang="ts">
	import type { ActorTransformRailProps } from '#types/components/ActorTransformDialog.d.ts';
	import localize from '#utils/localize.js';
	import Button from '#view/actorSheets/parts/Button.svelte';
	import RollModeMark from '#view/actorSheets/hero/sections/RollModeMark.svelte';

	let {
		result,
		actor,
		creatureName,
		note,
		transformLabel,
		transformIcon,
		disabledReason,
		ondrop,
		onclear,
		ontransform,
		oncancel,
	}: ActorTransformRailProps = $props();

	const TEXT = 'NIMBLE.transformation';
	const NUMBERS = `${TEXT}.numbers`;
	let dragOver = $state(false);

	const modeOf = (label: string, mod: string, rollMode: number) =>
		rollMode === 0
			? null
			: {
					value: rollMode,
					label: localize(`${NUMBERS}.${rollMode > 0 ? 'saveAdvantage' : 'saveDisadvantage'}`, {
						save: label,
						mod,
					}),
				};
</script>

<aside
	class="rail nimble-chrome"
	class:over={dragOver}
	aria-label={result.heading}
	ondragover={(event) => {
		event.preventDefault();
		dragOver = true;
	}}
	ondragleave={() => {
		dragOver = false;
	}}
	ondrop={(event) => {
		dragOver = false;
		ondrop(event);
	}}
>
	<div class="art">
		{#if creatureName}
			{#if result.img}<img class="big" src={result.img} alt="" />{/if}
			<div class="fade"></div>
			<span class="from"><img src={actor.img} alt="" /><span>{actor.name}</span></span>
			<button
				type="button"
				class="nimble-u-reset-button remove"
				aria-label={localize(`${TEXT}.removeCreature`, { name: creatureName })}
				data-tooltip={localize(`${TEXT}.removeCreature`, { name: creatureName })}
				onclick={onclear}><i class="fa-solid fa-xmark"></i></button
			>
			<div class="who">
				<h2>{result.heading}</h2>
				<span class="meta">{result.info}</span>
			</div>
		{:else}
			<div class="drop">
				<i class="fa-solid fa-arrow-down-to-bracket"></i>{localize(`${TEXT}.dragHere`)}
			</div>
		{/if}
	</div>
	<div class="body">
		<div class="narrow-who">
			<b>{result.heading}</b><span>{result.info}</span>
		</div>
		<div class="plates">
			<div class="plate">
				<b
					>{#if result.hp}{result.hp.value}<small>/ {result.hp.max}</small>{:else}-{/if}</b
				>
				<span>{localize(`${TEXT}.summary.hp`)}</span>
			</div>
			<div class="plate">
				<b>{result.armor}</b>
				<span>{localize(`${TEXT}.summary.armor`)}</span>
			</div>
		</div>
		<div class="stats">
			{#each result.speeds as { label, value } (label)}
				<span>{label}<b>{value}</b></span>
			{/each}
			<span>{localize(`${TEXT}.summary.size`)}<b>{result.size}</b></span>
		</div>
		<div class="saves">
			{#each result.saves as { key, label, mod, rollMode } (key)}
				<span class="save {key}"
					><i>{label}</i><span>{mod}<RollModeMark mode={modeOf(label, mod, rollMode)} /></span
					></span
				>
			{/each}
		</div>
		{#if result.abilities !== null}
			<dl class="facts">
				<dt>{localize(`${TEXT}.summary.abilities`)}</dt>
				<dd>{result.abilities}</dd>
				<dt>{localize(`${TEXT}.summary.unusable`)}</dt>
				<dd>{result.unusable}</dd>
			</dl>
		{/if}
		{#if note}<p class="note">{note}</p>{/if}
		<div class="acts">
			<Button
				variant="primary"
				icon={transformIcon}
				label={transformLabel}
				autofocus
				disabled={!!disabledReason}
				tooltip={disabledReason || undefined}
				onclick={ontransform}
			/>
			{#if disabledReason}<p class="reason">{disabledReason}</p>{/if}
			<Button
				label={localize('NIMBLE.rollWindow.cancel')}
				tooltip={localize('NIMBLE.rollWindow.cancelHint')}
				onclick={oncancel}
			/>
		</div>
	</div>
</aside>

<style>
	.rail {
		flex: none;
		display: flex;
		flex-direction: column;
		width: 236px;
		min-height: 0;
		background: var(--nimble-ui-chrome);
		border-right: 1px solid var(--nimble-ui-line);
		color: var(--nimble-ui-ink);
	}
	.rail.over .art {
		outline: 2px solid var(--nimble-ui-highlight);
		outline-offset: -2px;
	}
	.art {
		position: relative;
		flex: none;
		height: 176px;
		overflow: hidden;
	}
	.big {
		display: block;
		width: 100%;
		height: 100%;
		border: 0;
		object-fit: cover;
		object-position: center 25%;
	}
	.fade {
		position: absolute;
		inset: 0;
		background: linear-gradient(to bottom, transparent 55%, var(--nimble-ui-chrome) 99%);
	}
	/* Over the Foundry header, which lies over the top of the window. */
	.from,
	.remove {
		position: absolute;
		top: 10px;
		z-index: 3;
		background: var(--nimble-ui-scrim);
		color: hsl(36, 58%, 90%);
	}
	.from {
		left: 10px;
		display: flex;
		align-items: center;
		gap: 6px;
		max-width: calc(100% - 56px);
		padding: 3px 8px 3px 3px;
		border-radius: 5px;
		font-size: 0.75rem;
		font-weight: 700;
	}
	.from span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.from img {
		flex: none;
		width: 24px;
		height: 24px;
		border: 0;
		border-radius: 3px;
		object-fit: cover;
		object-position: top;
	}
	.remove {
		right: 10px;
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 4px;
		font-size: 0.812rem;
	}
	.remove:hover {
		color: #fff;
	}
	.remove:focus-visible {
		outline: 2px solid var(--nimble-ui-focus);
	}
	.who {
		position: absolute;
		right: 12px;
		bottom: 6px;
		left: 12px;
	}
	h2 {
		margin: 0;
		border: 0;
		font-family: var(--nimble-primary-font);
		letter-spacing: 0;
		text-transform: none;
		font-size: 1.062rem;
		font-weight: 900;
		line-height: 1.1;
		color: var(--nimble-ui-highlight);
	}
	.meta {
		display: block;
		margin-top: 1px;
		font-size: 0.729rem;
		color: var(--nimble-ui-ink-muted);
	}
	.drop {
		position: absolute;
		inset: 10px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 8px;
		padding: 0 12px;
		border: 1px dashed var(--nimble-ui-ring);
		border-radius: 5px;
		font-size: 0.812rem;
		font-weight: 700;
		text-align: center;
		color: var(--nimble-ui-ink-dim);
	}
	.drop i {
		font-size: 1.25rem;
	}
	.body {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 8px 12px 12px;
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-color: var(--nimble-ui-ring) transparent;
	}
	.narrow-who {
		display: none;
	}
	.plates {
		display: grid;
		grid-template-columns: 1.6fr 1fr;
		gap: 5px;
	}
	.plate {
		display: flex;
		flex-direction: column;
		border: 1px solid var(--nimble-ui-highlight);
		border-radius: 5px;
		overflow: hidden;
		text-align: center;
	}
	.plate b {
		padding: 5px 4px 4px;
		font-size: 1.375rem;
		font-weight: 600;
		line-height: 1;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.plate small {
		margin-left: 4px;
		font-size: 0.812rem;
		color: var(--nimble-ui-ink-dim);
	}
	.plate > span {
		padding: 2px 0 3px;
		background: var(--nimble-bronze);
		font-size: 0.688rem;
		font-weight: 900;
		letter-spacing: 0.06em;
		line-height: 1;
		text-transform: uppercase;
		color: #181821;
	}
	.stats {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 2px 14px;
		font-size: 0.75rem;
		font-weight: 800;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--nimble-ui-ink-dim);
	}
	.stats b {
		margin-left: 4px;
		font-size: 0.875rem;
		letter-spacing: 0;
		color: var(--nimble-ui-ink);
	}
	.saves {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 4px;
	}
	.save {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 3px 0;
		border-radius: 3px;
		background: var(--nimble-ui-well);
		font-size: 0.875rem;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
		color: var(--nimble-ui-ink);
	}
	.save > span {
		display: inline-flex;
		align-items: center;
		gap: 2px;
	}
	/* The rail is dark in both themes, so the ability colours are lightened for it. */
	.save i {
		font-size: 0.625rem;
		font-style: normal;
		letter-spacing: 0.06em;
	}
	.strength i {
		color: color-mix(in srgb, var(--nimble-ability-strength-color) 60%, #fff);
	}
	.dexterity i {
		color: color-mix(in srgb, var(--nimble-ability-dexterity-color) 60%, #fff);
	}
	.intelligence i {
		color: color-mix(in srgb, var(--nimble-ability-intelligence-color) 60%, #fff);
	}
	.will i {
		color: color-mix(in srgb, var(--nimble-ability-will-color) 60%, #fff);
	}
	.facts {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 3px 8px;
		margin: 0;
		font-size: 0.75rem;
	}
	.facts dt {
		padding-top: 1px;
		font-size: 0.688rem;
		font-weight: 800;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--nimble-ui-ink-dim);
	}
	.facts dd {
		margin: 0;
		font-weight: 600;
		color: var(--nimble-ui-ink);
		overflow-wrap: anywhere;
	}
	.note,
	.reason {
		margin: 0;
		font-size: 0.75rem;
		line-height: 1.35;
		color: var(--nimble-ui-ink-muted);
	}
	.reason {
		text-align: center;
	}
	.acts {
		margin-top: auto;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.acts :global(.btn) {
		flex: none;
		width: 100%;
		height: 30px;
	}
	.acts :global(.btn.primary) {
		height: 36px;
	}

	/* A narrow window: the rail is a band over the presets, and the window foot has the buttons. */
	@container transform-window (width < 560px) {
		.rail {
			flex-direction: row;
			width: auto;
			border-right: 0;
			border-bottom: 1px solid var(--nimble-ui-line);
		}
		.art {
			width: 132px;
			height: auto;
			min-height: 140px;
		}
		.fade {
			background: linear-gradient(to right, transparent 55%, var(--nimble-ui-chrome) 99%);
		}
		.from {
			padding: 3px;
		}
		.from span,
		.who,
		.saves,
		.facts,
		.acts {
			display: none;
		}
		.body {
			padding: 10px 12px 10px 4px;
			gap: 7px;
		}
		/* Clear of the close button of the window. */
		.narrow-who {
			display: flex;
			flex-direction: column;
			padding-right: 28px;
		}
		.narrow-who b {
			font-size: 1rem;
			font-weight: 900;
			line-height: 1.15;
			color: var(--nimble-ui-highlight);
		}
		.narrow-who span {
			font-size: 0.729rem;
			color: var(--nimble-ui-ink-muted);
		}
	}
</style>
