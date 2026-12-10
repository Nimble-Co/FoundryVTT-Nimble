<script>
	import { SYSTEM_ID } from '#system';
	import ActivationCard from './ActivationCard.svelte';
	import { cardMeta } from './cardMeta.ts';

	const { messageDocument } = $props();

	let { description: text, isIdentified, name } = $derived(messageDocument.reactive.system);

	let subheading = $derived(cardMeta(messageDocument.reactive));
	// An object that is not identified never opens its item.
	let itemUuid = $derived(
		isIdentified ? (messageDocument.reactive.flags?.[SYSTEM_ID]?.itemUuid ?? null) : null,
	);
	let shownText = $derived(isIdentified ? text.public : text.unidentified);
</script>

<ActivationCard
	{messageDocument}
	heading={isIdentified ? name.public : name.unidentified}
	headingUuid={itemUuid}
	{subheading}
>
	{#snippet description()}
		{#if shownText.length}
			<section class="nimble-card-section nimble-card-section--description">
				{@html shownText}
			</section>
		{/if}
	{/snippet}
</ActivationCard>
