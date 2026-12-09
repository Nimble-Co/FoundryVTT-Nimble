<script lang="ts">
	import type { ActivationCardProps } from '#types/components/ActivationCard.d.ts';
	import type { NimbleChatMessage } from '#documents/chatMessage.ts';

	import { setContext, untrack } from 'svelte';
	import calculateHeaderTextColor from '../dataPreparationHelpers/calculateHeaderTextColor.js';

	import ActivationCardTail from './components/ActivationCardTail.svelte';
	import CardBodyHeader from './components/CardBodyHeader.svelte';
	import CardEvents from './components/CardEvents.svelte';
	import CardHeader from './components/CardHeader.svelte';
	import CostLines from './components/CostLines.svelte';
	import FreeUseLine from './components/FreeUseLine.svelte';
	import ItemCardEffects from './components/ItemCardEffects.svelte';
	import Targets from './components/Targets.svelte';
	import TemplateSection from './components/TemplateSection.svelte';
	import { setTargetsSectionShown } from './targetsSection.ts';

	let {
		messageDocument,
		heading,
		headingUuid,
		subheading,
		showsSteps = true,
		tags,
		description,
		footer,
	}: ActivationCardProps = $props();

	const card = $derived(messageDocument.reactive as NimbleChatMessage);
	const image = $derived((card.system as { image?: string }).image || 'icons/svg/item-bag.svg');
	const headerBackgroundColor = $derived(card.author?.color);
	const headerTextColor = $derived(calculateHeaderTextColor(headerBackgroundColor));

	setContext(
		'messageDocument',
		untrack(() => messageDocument),
	);
	setTargetsSectionShown(untrack(() => showsSteps));
</script>

<CardHeader {messageDocument} />

<article
	class="nimble-chat-card__body"
	style="--nimble-user-background-color: {headerBackgroundColor}; --nimble-user-text-color: {headerTextColor};"
>
	<CardBodyHeader {image} alt={heading} {heading} {headingUuid} {subheading} />

	<CostLines />

	<FreeUseLine />

	{@render tags?.()}

	{#if showsSteps}
		<Targets />
	{/if}

	<TemplateSection {messageDocument} name={heading} />

	{@render description?.()}

	{#if showsSteps}
		<ItemCardEffects />
	{/if}

	<ActivationCardTail>
		{@render footer?.()}
	</ActivationCardTail>

	<CardEvents {messageDocument} />
</article>
