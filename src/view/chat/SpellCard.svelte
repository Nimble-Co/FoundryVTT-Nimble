<script>
	import { SYSTEM_ID } from '#system';
	import localize from '#utils/localize.js';
	import ActivationCard from './ActivationCard.svelte';
	import { cardMeta } from './cardMeta.ts';

	function getUpcastingDescriptionLabel(tier, content) {
		if (!content) return null;
		if (tier === 0) return 'At Higher Levels';
		return 'Upcasting';
	}

	let { messageDocument } = $props();

	let { description: text, spellName, tier, upcast } = $derived(messageDocument.reactive.system);

	let subheading = $derived(cardMeta(messageDocument.reactive, { showsHealing: true }));
	let itemUuid = $derived(messageDocument.reactive.flags?.[SYSTEM_ID]?.itemUuid ?? null);

	let higherLevelContent = $derived(text.higherLevelEffect);
	let upcastContent = $derived(tier > 0 ? text.upcastEffect : '');
	let higherLevelLabel = $derived(getUpcastingDescriptionLabel(0, higherLevelContent));
	let upcastLabel = $derived(getUpcastingDescriptionLabel(tier, upcastContent));

	let upcastSummary = $derived.by(() => {
		if (!upcast?.isUpcast) return null;
		const level = String(upcast.manaSpent);
		return upcast.choiceLabel
			? localize('NIMBLE.chat.events.inlineUse.upcastWith', { level, choice: upcast.choiceLabel })
			: localize('NIMBLE.chat.events.inlineUse.upcast', { level });
	});
</script>

<ActivationCard {messageDocument} heading={spellName} headingUuid={itemUuid} {subheading}>
	{#snippet description()}
		{#if text.baseEffect || higherLevelContent || upcastContent}
			<section class="nimble-card-section nimble-card-section--description">
				{#if text.baseEffect}
					{@html text.baseEffect}
				{:else}
					No description available.
				{/if}

				{#if higherLevelContent}
					<h4 class="nimble-heading" data-heading-variant="section">
						{higherLevelLabel}
					</h4>

					{@html higherLevelContent}
				{/if}

				{#if upcastContent}
					<h4 class="nimble-heading" data-heading-variant="section">
						{upcastLabel}
					</h4>

					{@html upcastContent}
				{/if}
			</section>
		{/if}
	{/snippet}

	{#snippet footer()}
		{#if upcastSummary}
			<section class="nimble-card-section nimble-upcast-indicator">
				<i class="fa-solid fa-arrow-up-right-dots"></i>
				{upcastSummary}
			</section>
		{/if}
	{/snippet}
</ActivationCard>

<style>
	.nimble-upcast-indicator {
		--nimble-card-section-padding: 0.5rem;

		background: var(--nimble-chat-upcast-background);
		color: var(--nimble-chat-upcast-color);
		font-weight: 600;
		text-align: center;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
	}

	[data-heading-variant='section'] {
		--nimble-heading-margin: 0.75rem 0 0.25rem 0;
	}

	:global([data-heading-variant='section'] + *) {
		margin-block-start: 0;
	}
</style>
