<script lang="ts">
	import type { SummonCreatureNodeProps } from '#types/components/SummonCreatureNode.d.ts';
	import {
		placementFromStep,
		stepTakesASquare,
		summonedFromStep,
		summonFromCard,
	} from '#utils/chat/summonFromCard.ts';
	import localize from '#utils/localize.ts';
	import { createCardStep } from './cardStep.svelte.ts';
	import EffectStepRow from './EffectStepRow.svelte';

	let { node }: SummonCreatureNodeProps = $props();

	const step = createCardStep(
		() => node.id,
		(card) => summonFromCard(card, node),
	);

	// A summon goes on the map rather than onto a target, so the row is offered whenever the user
	// may change the card at all.
	const context = $derived(step.rowContext({ recipient: 'self' }));
	const name = $derived(node.text.trim() || localize('NIMBLE.activationEffects.summonCreature'));
	const takesASquare = $derived(context ? stepTakesASquare(context.card, node) : true);
	const summoned = $derived(context ? summonedFromStep(context.card, node.id) : null);
	const placement = $derived(context ? placementFromStep(context.card, node.id) : undefined);
	const canPlace = $derived(!summoned || placement === 'pending');
	const appliedLines = $derived(
		placement === 'dismissed'
			? [localize('NIMBLE.summons.dismissed')]
			: !canPlace
				? [localize(takesASquare ? 'NIMBLE.summons.placed' : 'NIMBLE.summons.summoned')]
				: [],
	);
</script>

{#if context}
	<EffectStepRow
		img="icons/svg/mystery-man.svg"
		{name}
		{appliedLines}
		notes={[]}
		button={context.canApply && canPlace
			? {
					label: localize(takesASquare ? 'NIMBLE.summons.place' : 'NIMBLE.summons.summon'),
					disabled: false,
					tooltip: null,
				}
			: null}
		busy={step.busy}
		onApply={step.apply}
	/>
{/if}
