<script lang="ts">
	import type { StepChipProps } from '#types/components/StepChip.d.ts';

	let {
		label,
		text,
		img = null,
		icon = null,
		value = null,
		valueTooltip = null,
		onValue = null,
		valueOpen = false,
		valueLabel = '',
		done = false,
		disabled = false,
		busy = false,
		onclick = null,
		undo = null,
	}: StepChipProps = $props();

	const inert = $derived(done || disabled || busy || !onclick);

	function click() {
		if (!inert) onclick?.();
	}
</script>

<span
	class="nimble-step-chip"
	class:nimble-step-chip--done={done}
	class:nimble-step-chip--static={!onclick && !done}
>
	{#if done}
		<i class="fa-solid fa-check nimble-step-chip__check" aria-hidden="true"></i>
	{/if}
	{#if value !== null && onValue}
		<button
			class="nimble-step-chip__value nimble-step-chip__value--button"
			type="button"
			aria-expanded={valueOpen}
			aria-label={valueLabel}
			data-tooltip={valueTooltip || valueLabel}
			data-tooltip-class={valueTooltip ? 'nimble-tooltip nimble-tooltip--roll' : undefined}
			onclick={onValue}>{value}</button
		>
	{/if}
	<button
		class="nimble-step-chip__main"
		type="button"
		aria-label={label}
		aria-disabled={inert ? 'true' : undefined}
		aria-busy={busy ? 'true' : undefined}
		data-tooltip={label}
		data-tooltip-direction="UP"
		onclick={click}
	>
		{#if value !== null && !onValue}
			<b
				class="nimble-step-chip__value"
				data-tooltip={valueTooltip || undefined}
				data-tooltip-class={valueTooltip ? 'nimble-tooltip nimble-tooltip--roll' : undefined}
				>{value}</b
			>
		{:else if img}
			<img class="nimble-step-chip__img" src={img} alt="" />
		{:else if icon}
			<i class="{icon} nimble-step-chip__icon" aria-hidden="true"></i>
		{/if}
		<span class="nimble-step-chip__text">{text}</span>
	</button>
	{#if undo}
		<button
			class="nimble-step-chip__undo"
			type="button"
			aria-label={undo.label}
			data-tooltip={undo.label}
			data-tooltip-direction="UP"
			onclick={undo.onclick}
		>
			<i class="fa-solid fa-rotate-left" aria-hidden="true"></i>
		</button>
	{/if}
</span>

<style lang="scss">
	// Every part sits on one 1.125rem line, so a value, an image and an icon line up from chip to chip.
	.nimble-step-chip {
		--chip-glyph: 1.125rem;
		--chip-pad: 0.375rem;

		display: inline-flex;
		flex: none;
		align-items: center;
		max-width: 100%;
		min-width: 0;
		height: 1.625rem;
		box-sizing: border-box;
		border: 1px solid var(--nimble-card-border-color);
		border-radius: 4px;
		background: var(--nimble-basic-button-background-color, transparent);
		font-size: var(--nimble-xs-text);
		font-weight: 600;
		line-height: 1;
		color: var(--nimble-dark-text-color);

		&--done {
			border-style: dashed;
			background: transparent;
			font-weight: 500;
			color: var(--nimble-medium-text-color);
		}

		&--static {
			background: transparent;
		}

		&__main,
		&__value--button,
		&__undo {
			all: unset;
			box-sizing: border-box;
			display: inline-flex;
			align-items: center;
			height: 100%;
			cursor: pointer;

			&:focus-visible {
				outline: 2px solid var(--nimble-card-text-color);
				outline-offset: -2px;
				border-radius: 3px;
			}
		}

		&__main {
			gap: 0.3125rem;
			min-width: 0;
			padding-inline: var(--chip-pad) 0.5rem;

			&:hover:not([aria-disabled='true']) {
				background: var(--nimble-ui-hover, hsla(41, 18%, 54%, 0.18));
			}

			&[aria-disabled='true'] {
				cursor: default;
			}
		}

		&__check {
			flex: none;
			margin-inline-start: var(--chip-pad);
			font-size: 0.6875rem;
			color: var(--nimble-roll-success-color, #4a8a3a);
		}

		// A check takes the place of the start padding of the next part.
		&__check + &__main {
			padding-inline-start: 0.3125rem;
		}

		&__check + &__value--button {
			margin-inline-start: 0.3125rem;
		}

		&__value {
			display: inline-grid;
			flex: none;
			place-items: center;
			min-width: var(--chip-glyph);
			height: var(--chip-glyph);
			padding: 0 0.1875rem;
			box-sizing: border-box;
			border-radius: 2px;
			background: color-mix(in srgb, var(--nimble-card-border-color) 35%, transparent);
			font-weight: 700;
			font-variant-numeric: tabular-nums;
		}

		&__value--button {
			display: inline-grid;
			height: var(--chip-glyph);
			margin-inline-start: var(--chip-pad);

			&:hover,
			&[aria-expanded='true'] {
				background: color-mix(in srgb, var(--nimble-card-border-color) 70%, transparent);
			}
		}

		&__value--button + &__main {
			padding-inline-start: 0.3125rem;
		}

		&--done &__value {
			background: transparent;
		}

		&__img,
		&__icon {
			flex: none;
			width: var(--chip-glyph);
			height: var(--chip-glyph);
		}

		// The plate of the Events lines, so a white icon shows in both themes.
		&__img {
			border: 0;
			border-radius: 2px;
			background: var(--nimble-card-status-icon-plate);
			object-fit: cover;
		}

		&__icon {
			display: inline-grid;
			place-items: center;
			font-size: 0.75rem;
		}

		&__text {
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		&__undo {
			flex: none;
			justify-content: center;
			width: 1.5rem;
			border-inline-start: 1px dashed var(--nimble-card-border-color);
			font-size: 0.6875rem;
			color: var(--nimble-medium-text-color);

			&:hover {
				color: var(--nimble-dark-text-color);
				background: var(--nimble-ui-hover, hsla(41, 18%, 54%, 0.18));
			}
		}
	}
</style>
