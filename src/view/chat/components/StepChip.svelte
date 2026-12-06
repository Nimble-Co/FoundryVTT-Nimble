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

<span class="nimble-step-chip" class:nimble-step-chip--done={done}>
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
		{#if done}
			<i class="fa-solid fa-check nimble-step-chip__check" aria-hidden="true"></i>
		{/if}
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
	.nimble-step-chip {
		display: inline-flex;
		align-items: stretch;
		max-width: 100%;
		min-width: 0;
		height: 1.625rem;
		border: 1px solid var(--nimble-card-border-color);
		border-radius: 4px;
		background: var(--nimble-basic-button-background-color, transparent);
		font-size: var(--nimble-xs-text);
		font-weight: 600;
		color: var(--nimble-dark-text-color);

		&--done {
			border-style: dashed;
			background: transparent;
			font-weight: 500;
			color: var(--nimble-medium-text-color);
		}

		button {
			all: unset;
			box-sizing: border-box;
			display: inline-flex;
			align-items: center;
			cursor: pointer;

			&:focus-visible {
				outline: 2px solid var(--nimble-ui-focus, var(--color-warm-2, #c9a24a));
				outline-offset: 1px;
				border-radius: 3px;
			}
		}

		&__main {
			gap: 0.3rem;
			min-width: 0;
			padding: 0 0.5rem 0 0.3rem;

			&:hover:not([aria-disabled='true']) {
				background: var(--nimble-ui-hover, hsla(41, 18%, 54%, 0.18));
			}

			&[aria-disabled='true'] {
				cursor: default;
			}
		}

		&__value {
			display: inline-grid;
			place-items: center;
			min-width: 1.125rem;
			height: 1.125rem;
			padding: 0 0.15rem;
			border-radius: 2px;
			background: color-mix(in srgb, var(--nimble-card-border-color) 35%, transparent);
			font-weight: 700;
			font-variant-numeric: tabular-nums;
		}

		&__value--button {
			align-self: center;
			margin-inline-start: 0.3rem;

			& + .nimble-step-chip__main {
				padding-inline-start: 0.35rem;
			}

			cursor: pointer;

			&:hover,
			&[aria-expanded='true'] {
				background: color-mix(in srgb, var(--nimble-card-border-color) 65%, transparent);
			}
		}

		&--done &__value {
			background: transparent;
		}

		&__undo {
			justify-content: center;
			width: 1.375rem;
			border-inline-start: 1px dashed var(--nimble-card-border-color);
			color: var(--nimble-medium-text-color);

			&:hover {
				color: var(--nimble-dark-text-color);
				background: var(--nimble-ui-hover, hsla(41, 18%, 54%, 0.18));
			}
		}

		&__img {
			flex: none;
			width: 1.125rem;
			height: 1.125rem;
			border: 0;
			border-radius: 2px;
			object-fit: cover;
		}

		&__icon {
			flex: none;
			width: 1.125rem;
			text-align: center;
		}

		&__check {
			flex: none;
			color: var(--nimble-roll-success-color, #4a8a3a);
		}

		&__text {
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
	}
</style>
