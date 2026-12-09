<script lang="ts">
	import type { Snippet } from 'svelte';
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

	interface Props {
		messageDocument: NimbleChatMessage;
		heading: string;
		headingUuid: string | null;
		subheading: string;
		/** Off for a feature that only describes, such as a class or ancestry feature. */
		showsSteps?: boolean;
		tags?: Snippet;
		description?: Snippet;
		footer?: Snippet;
	}

	let {
		messageDocument,
		heading,
		headingUuid,
		subheading,
		showsSteps = true,
		tags,
		description,
		footer,
	}: Props = $props();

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
