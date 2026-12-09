<script lang="ts">
	import type { ActivationCardTailProps } from '#types/components/ActivationCard.d.ts';
	import type { NimbleChatMessage } from '#documents/chatMessage.ts';

	import { getContext } from 'svelte';
	import ActionDeltaSummaryNode from './ActionDeltaSummaryNode.svelte';
	import ChaosButton from './ChaosButton.svelte';
	import ChargeConsumptionNode from './ChargeConsumptionNode.svelte';
	import ConcentrationNode from './ConcentrationNode.svelte';
	import GrantedActionOffers from './GrantedActionOffers.svelte';
	import IncomingReactionPrompts from './IncomingReactionPrompts.svelte';
	import { cardPrimaryRoll } from './attackOutcomeTags.ts';

	let { children }: ActivationCardTailProps = $props();

	const messageDocument = getContext<NimbleChatMessage>('messageDocument');

	const showsChaos = $derived(
		messageDocument.type !== 'object' && !cardPrimaryRoll(messageDocument.reactive.system as never),
	);
</script>

<GrantedActionOffers />

{#if showsChaos}
	<ChaosButton />
{/if}
<IncomingReactionPrompts place="options" />

<ChargeConsumptionNode />

<ActionDeltaSummaryNode />

<ConcentrationNode />

{@render children?.()}
