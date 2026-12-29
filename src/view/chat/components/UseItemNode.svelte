<script lang="ts">
	import type { UseItemNodeProps } from '#types/components/UseItemNode.d.ts';
	import { cardEventText } from '#utils/chat/cardEvents.ts';
	import localize from '#utils/localize.ts';
	import { spellTiersText } from '#utils/useItemFree/spellsInTiers.ts';
	import {
		itemStepUsed,
		shownStepItems,
		useItemFromCard,
	} from '#utils/useItemStep/useItemFromCard.ts';
	import { createCardStep } from './cardStep.svelte.ts';
	import EffectStepRow from './EffectStepRow.svelte';

	let { node }: UseItemNodeProps = $props();

	const WORDS = 'NIMBLE.useItemStep.card';
	const step = createCardStep(
		() => node.id,
		(card) => useItemFromCard(card, node),
	);

	const context = $derived(step.rowContext({ recipient: 'self' }));
	const items = $derived(shownStepItems(context?.card, node));
	const name = $derived(
		node.spellTiers
			? localize(`${WORDS}.spell`, { tiers: cardEventText(spellTiersText(node.spellTiers)) })
			: items.length === 1
				? items[0].name
				: localize(`${WORDS}.oneOf`, { names: items.map((item) => item.name).join(', ') }),
	);
	const used = $derived(!!context && itemStepUsed(context.card, node.id));
	const button = $derived(
		node.when === 'button' && !used && context?.canApply
			? { label: localize(`${WORDS}.use`), disabled: false, tooltip: null }
			: null,
	);
</script>

{#if context}
	<EffectStepRow
		img={(!node.spellTiers && node.items[0]?.img) || 'icons/svg/item-bag.svg'}
		{name}
		uuid={!node.spellTiers && items.length === 1 ? items[0].uuid : null}
		appliedLines={used ? [localize(`${WORDS}.used`)] : []}
		notes={node.text.trim() ? [node.text] : []}
		{button}
		busy={step.busy}
		onApply={step.apply}
	/>
{/if}
