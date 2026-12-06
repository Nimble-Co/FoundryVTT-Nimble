<script lang="ts">
	import type { InlineUseBodyProps } from '#types/components/InlineUseBody.d.ts';

	import { setContext, untrack } from 'svelte';
	import { useItemName } from '#utils/chat/inlineUseState.js';
	import localize from '#utils/localize.js';
	import ActionDeltaSummaryNode from './ActionDeltaSummaryNode.svelte';
	import ChaosButton from './ChaosButton.svelte';
	import ChargeConsumptionNode from './ChargeConsumptionNode.svelte';
	import ConcentrationNode from './ConcentrationNode.svelte';
	import GrantedActionOffers from './GrantedActionOffers.svelte';
	import IncomingReactionPrompts from './IncomingReactionPrompts.svelte';
	import ItemCardEffects from './ItemCardEffects.svelte';
	import Targets from './Targets.svelte';
	import TemplateSection from './TemplateSection.svelte';
	import { cardPrimaryRoll } from './attackOutcomeTags.ts';
	import { setTargetsSectionShown } from '../targetsSection.ts';

	let { use, label }: InlineUseBodyProps = $props();

	const system = untrack(() => use.system as { featureType?: string });
	const itemName = untrack(() => useItemName(use.system));
	const isFeature = untrack(() => use.type === 'feature');
	const showsSteps =
		!isFeature || system.featureType === 'feature' || system.featureType === 'monsterFeature';

	const upcast = $derived(
		(
			use.reactive.system as {
				upcast?: { isUpcast?: boolean; manaSpent?: number; choiceLabel?: string };
			}
		).upcast,
	);
	const upcastText = $derived.by(() => {
		if (!upcast?.isUpcast) return null;
		const level = String(upcast.manaSpent ?? 0);
		const W = 'NIMBLE.chat.events.inlineUse';
		return upcast.choiceLabel
			? localize(`${W}.upcastWith`, { level, choice: upcast.choiceLabel })
			: localize(`${W}.upcast`, { level });
	});

	setContext(
		'messageDocument',
		untrack(() => use),
	);
	setTargetsSectionShown(showsSteps);
</script>

<div class="nimble-inline-use" role="group" aria-label={label}>
	{#if showsSteps}
		<Targets />
	{/if}

	<TemplateSection messageDocument={use} name={itemName} />

	{#if showsSteps}
		<ItemCardEffects />
	{/if}

	<GrantedActionOffers />

	{#if use.type !== 'object' && !cardPrimaryRoll(use.reactive.system as never)}
		<ChaosButton />
	{/if}
	<IncomingReactionPrompts place="options" />

	<ChargeConsumptionNode />

	<ActionDeltaSummaryNode />

	<ConcentrationNode />

	{#if upcastText}
		<p class="nimble-inline-use__upcast">
			<i class="fa-solid fa-arrow-up-right-dots" aria-hidden="true"></i>
			{upcastText}
		</p>
	{/if}
</div>

<style lang="scss">
	// The steps of the use as compact rows under its line: a value or an image, its words, and its
	// normal button on one row, with no section frames.
	.nimble-inline-use {
		--nimble-card-section-padding: 0.125rem 0;

		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		margin-inline-start: calc(1.375rem + 0.4375rem);
		padding-block: 0.125rem 0.25rem;
		font-size: var(--nimble-sm-text);

		:global(.nimble-card-section) {
			margin: 0;
			border: 0;
		}

		:global(.nimble-card-section--apply-effects > .nimble-section-header) {
			display: none;
		}

		:global(.nimble-card-section--apply-effects) {
			gap: 0.25rem;
		}

		:global(.nimble-effect) {
			padding: 0;
		}

		// One damage row and its Apply Damage button share a row.
		:global(.nimble-card-section:has(> .nimble-effect:nth-of-type(2) .nimble-apply-damage)) {
			display: grid;
			grid-template-columns: minmax(0, 1fr) auto;
			align-items: center;
			column-gap: 0.4375rem;
		}

		:global(.nimble-card-section:has(> .nimble-effect:nth-of-type(2) .nimble-apply-damage) > *) {
			grid-column: 1 / -1;
		}

		:global(
			.nimble-card-section:has(> .nimble-effect:nth-of-type(2) .nimble-apply-damage)
				> .nimble-effect
		) {
			grid-column: auto;
		}

		:global(.nimble-apply-damage) {
			display: flex;
			justify-content: flex-end;
		}

		:global(.nimble-effect:has(> .healing-actions > .nimble-button--apply-healing)) {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 0.25rem 0.4375rem;
		}

		:global(.nimble-effect:has(> .healing-actions > .nimble-button--apply-healing) > .roll) {
			flex: 1;
			min-width: 0;
		}

		:global(.roll__total) {
			width: 1.75rem;
			height: 1.5rem;
			font-size: var(--nimble-sm-text);
		}

		:global(.roll__label) {
			font-size: var(--nimble-sm-text);
			font-weight: 700;
		}

		:global(.nimble-apply-effect__img) {
			width: 1.5rem;
			height: 1.5rem;
		}

		// The buttons are as small as the buttons of the lines.
		:global(
			:is(.nimble-button--apply-damage, .nimble-button--apply-healing, .nimble-apply-effect__button)
		) {
			flex: none;
			width: auto;
			height: auto;
			min-height: 1.5rem;
			padding: 0 0.5625rem;
			font-size: var(--nimble-xs-text);
			font-weight: 600;
			line-height: 1.4;
			white-space: nowrap;
		}

		:global(.nimble-move-node) {
			font-size: var(--nimble-xs-text);
		}

		&__upcast {
			display: flex;
			align-items: center;
			gap: 0.4375rem;
			margin: 0;
			color: var(--nimble-chat-upcast-color);
			font-size: var(--nimble-xs-text);
			font-weight: 600;
		}
	}
</style>
