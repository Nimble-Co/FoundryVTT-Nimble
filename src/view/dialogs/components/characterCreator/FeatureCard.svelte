<script lang="ts">
	import type { FeatureCardProps } from '#types/components/ClassFeatureSelection.d.ts';
	import { createFeatureCardState } from './FeatureCard.svelte.ts';
	import SelectionIndicator from '#view/components/SelectionIndicator.svelte';
	import SourceTag from '#view/components/SourceTag.svelte';
	import SpellReferenceCard from './SpellReferenceCard.svelte';
	import getItemSource from '#utils/documents/getItemSource.ts';
	import localize from '#utils/localize.js';

	let {
		feature,
		label,
		image,
		details,
		isSelected = false,
		isDisabled = false,
		onSelect,
		asHeader = false,
		showSourceLabel = false,
		trailing,
	}: FeatureCardProps = $props();

	const title = $derived(label ?? feature.name);
	const state = createFeatureCardState(() => feature);

	// Whether this card is in selectable mode
	const isSelectable = $derived(!!onSelect);
	// Only expandable when there's actual description text to reveal
	const isExpandable = $derived(!!details || state.hasDescription);

	function handleRowClick() {
		// Clicking the row toggles expansion only when there's a description to show
		if (!isExpandable) return;
		state.toggleExpanded();
	}

	function handleSelectClick(e: MouseEvent) {
		e.stopPropagation(); // Prevent row click from firing
		if (isDisabled) return;
		onSelect?.();
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.target !== e.currentTarget) return;
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			handleRowClick();
		}
	}
</script>

<li
	class="feature-item"
	class:expanded={state.isExpanded}
	class:non-expandable={!isExpandable}
	class:as-header={asHeader}
>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<!-- role and tabindex are set together only when expandable; the ternaries are correlated -->
	<div
		class="feature-row"
		class:selected={isSelected}
		class:selectable={isSelectable}
		class:disabled={isDisabled}
		role={isExpandable ? 'button' : undefined}
		aria-expanded={isExpandable ? state.isExpanded : undefined}
		tabindex={isExpandable ? 0 : undefined}
		onclick={handleRowClick}
		onkeydown={handleKeydown}
	>
		{#if isExpandable}
			<i class="fa-solid fa-chevron-down expand-arrow"></i>
		{/if}

		<img
			class="feature-row__img"
			src={image || feature.img || 'icons/svg/item-bag.svg'}
			alt={label ? '' : feature.name}
		/>

		<h4 class="feature-row__name nimble-heading" data-heading-variant="item">
			{title}
		</h4>

		{#if showSourceLabel}
			<SourceTag source={getItemSource(feature.uuid)} />
		{/if}

		{#if isSelectable || trailing}
			<div class="feature-row__actions">
				{#if trailing}
					{@render trailing()}
				{/if}

				{#if isSelectable}
					<SelectionIndicator
						selected={isSelected}
						onclick={handleSelectClick}
						tooltip={isSelected
							? localize('NIMBLE.classFeatureSelection.deselectFeature')
							: localize('NIMBLE.classFeatureSelection.selectFeature')}
						ariaLabel={isSelected
							? localize('NIMBLE.classFeatureSelection.deselectFeatureAriaLabel', {
									featureName: title,
								})
							: localize('NIMBLE.classFeatureSelection.selectFeatureAriaLabel', {
									featureName: title,
								})}
					/>
				{/if}
			</div>
		{/if}
	</div>

	{#if isExpandable}
		<div class="accordion-content">
			<div class="description">
				{#if details}
					{#if state.isExpanded}{@render details()}{/if}
				{:else}
					{#each state.descriptionParts as part}
						{#if part.type === 'spell' && part.spell}
							<SpellReferenceCard spell={part.spell} />
						{:else if part.type === 'text'}
							{@html part.content}
						{/if}
					{/each}
				{/if}
			</div>
		</div>
	{/if}
</li>

<style lang="scss">
	.feature-item {
		margin-bottom: 0.5rem;
		&:last-child {
			margin-bottom: 0;
		}
		list-style: none;
		overflow: hidden;
		display: grid;
		grid-template-rows: 50px 0fr;
		transition: grid-template-rows 0.3s ease;

		&.expanded {
			grid-template-rows: 50px 1fr;

			.feature-row {
				border-bottom-left-radius: 0;
				border-bottom-right-radius: 0;
			}

			.expand-arrow {
				transform: rotate(180deg);
			}

			.accordion-content {
				opacity: 1;
			}
		}

		&.non-expandable {
			grid-template-rows: 50px;

			.feature-row {
				cursor: default;

				// A plain header (no description, not selectable) shouldn't react to hover
				&:not(.selectable):hover {
					border-color: var(--nimble-card-border-color);
				}
			}
		}

		// Bare header mode: no card chrome, so the card reads as a section heading rather
		// than a nested box.
		&.as-header {
			.feature-row {
				background: transparent;
				border-color: transparent;
				border-radius: 0;
				padding-left: 0;

				// Never show a hover border on the header. The `:not(.selectable)` variant
				// matches the specificity of the .non-expandable hover rule above so this one
				// wins by source order (the header is also .non-expandable).
				&:hover,
				&:not(.selectable):hover {
					border-color: transparent;
				}
			}
		}
	}

	.feature-row {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		height: 50px;
		padding: 0.5rem;
		position: relative;
		cursor: pointer;
		background: var(--nimble-box-background-color);
		border: 1px solid var(--nimble-card-border-color);
		border-radius: 4px;
		transition: all 0.3s ease;

		&:hover {
			border-color: var(--nimble-accent-color);
		}

		&.selected {
			border-color: var(--nimble-accent-color);
			background: color-mix(
				in srgb,
				var(--nimble-accent-color) 10%,
				var(--nimble-box-background-color)
			);
		}

		&.disabled {
			opacity: 0.5;
		}

		.expand-arrow {
			font-size: 0.875rem;
			transition: transform 0.3s ease;
			color: var(--nimble-medium-text-color);
		}

		.feature-row__img {
			width: 36px;
			height: 36px;
			margin: 0;
			padding: 0;
			display: block;
			border-radius: 4px;
			object-fit: cover;
		}

		.feature-row__name {
			flex: 1;
			margin: 0;
			padding: 0;
			line-height: 1;
		}

		.feature-row__actions {
			display: flex;
			align-items: center;
			gap: 0.5rem;
			margin-left: auto;
		}
	}

	.accordion-content {
		background: transparent;
		border: 1px solid var(--nimble-card-border-color);
		border-top: none;
		border-radius: 0 0 4px 4px;
		padding: 0 0.75rem;
		overflow: hidden;
		opacity: 0;
		transition: opacity 0.3s ease;

		.description {
			margin-bottom: 0.5rem;
			max-height: 300px;
			overflow-y: auto;
			line-height: 1.5;

			:global(h3) {
				margin-top: 0.5rem;
				margin-bottom: 0.25rem;
				font-size: 0.95rem;
				font-weight: 600;
			}

			:global(p) {
				margin-bottom: 0.5rem;

				&:last-child {
					margin-bottom: 0;
				}
			}
		}
	}
</style>
