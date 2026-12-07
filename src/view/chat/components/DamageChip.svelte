<script lang="ts">
	import type { NimbleChatMessage } from '#documents/chatMessage.ts';
	import type { DamageChipProps } from '#types/components/DamageChip.d.ts';

	import { getContext } from 'svelte';
	import localize from '#utils/localize.ts';
	import { pendingKeepOf } from '#utils/rolls/cardRollState.ts';
	import { isAwaitingDeferredRoll } from '#utils/treeManipulation/isAwaitingDeferredRoll.ts';
	import DamageBackLines from './DamageBackLines.svelte';
	import DamageNode from './DamageNode.svelte';
	import DamageOutcomeNode from './DamageOutcomeNode.svelte';
	import IncomingReactionPrompts from './IncomingReactionPrompts.svelte';
	import LatchedMissButton from './LatchedMissButton.svelte';
	import RicochetLine from './RicochetLine.svelte';
	import StepChip from './StepChip.svelte';
	import { damageOutcomeMultiplier } from './damageRollCaption.ts';

	let { nodes }: DamageChipProps = $props();

	const messageDocument = getContext<NimbleChatMessage>('messageDocument');
	const { damageTypes } = CONFIG.NIMBLE as unknown as { damageTypes: Record<string, string> };
	const W = 'NIMBLE.chat.events.inlineUse';

	let detailsOpen = $state(false);
	let rolling = $state(false);

	const card = $derived(messageDocument.reactive);
	const rolled = $derived(nodes.filter((node) => !isAwaitingDeferredRoll(node as never)));
	const awaiting = $derived(nodes.filter((node) => isAwaitingDeferredRoll(node as never)));
	const canRollDamage = $derived(messageDocument.canRollDeferredDamage() === true);

	function totalOf(node: DamageChipProps['nodes'][number]): number {
		const outcome =
			node.type === 'damageOutcome'
				? node.outcome
				: (card.system as { isMiss?: boolean }).isMiss
					? 'noDamage'
					: 'fullDamage';
		const multiplier = outcome === 'noDamage' ? 1 : (node.damageMultiplier ?? 1);
		return Math.ceil(Number(node.roll?.total ?? 0) * damageOutcomeMultiplier(outcome) * multiplier);
	}

	const total = $derived(rolled.reduce((sum, node) => sum + totalOf(node), 0));
	const types = $derived(
		[...new Set(rolled.map((node) => (node.damageType ? damageTypes[node.damageType] : '')))]
			.filter(Boolean)
			.join(' + ') || localize('NIMBLE.chat.applyDamage'),
	);
	const mayApply = $derived(card.mayApplyCardDamage?.() === true);
	const applied = $derived(card.isDamageApplied?.() === true);
	const waitsForKeep = $derived(!!pendingKeepOf(card.system as never));
	const canApply = $derived(card.cardDamage?.canApplyAll() !== false);
	const label = $derived.by(() => {
		const name = `${total} ${types}`;
		if (applied) return `${localize('NIMBLE.chat.damageApplied')}: ${name}`;
		if (waitsForKeep) return `${name}: ${localize('NIMBLE.chat.incomingReactions.keepFirst')}`;
		if (!canApply) return `${name}: ${localize('NIMBLE.chat.noDamageToApply')}`;
		return localize(`${W}.chip`, { action: localize('NIMBLE.chat.applyDamage'), name });
	});

	async function rollDamage(nodeId: string) {
		if (rolling) return;
		rolling = true;
		try {
			await messageDocument.rollDeferredDamage(nodeId);
		} catch (_error) {
			ui.notifications?.error(localize('NIMBLE.chat.rollDamageFailed'));
		} finally {
			rolling = false;
		}
	}
</script>

{#if rolled.length > 0}
	<StepChip
		value={total}
		onValue={() => (detailsOpen = !detailsOpen)}
		valueOpen={detailsOpen}
		valueLabel={localize(`${W}.dice`, { name: types })}
		text={types}
		{label}
		done={applied}
		disabled={!mayApply || !canApply || waitsForKeep}
		onclick={() => messageDocument.applyAllDamage()}
		undo={applied && game.user?.isGM
			? {
					label: localize('NIMBLE.chat.undoDamage'),
					onclick: () => void messageDocument.undoAppliedDamage(),
				}
			: null}
	/>
{/if}

{#if canRollDamage}
	{#each awaiting as node (node.id)}
		<StepChip
			icon="fa-solid fa-dice-d20"
			text={localize('NIMBLE.chat.rollDamage')}
			label={localize('NIMBLE.chat.rollDamage')}
			busy={rolling}
			onclick={() => rollDamage(node.id)}
		/>
	{/each}
{/if}

{#if detailsOpen && rolled.length > 0}
	<div class="nimble-damage-chip__details">
		{#each rolled as node (node.id)}
			{#if node.type === 'damageOutcome'}
				<DamageOutcomeNode {node} />
			{:else}
				<DamageNode {node} />
			{/if}
		{/each}
		<IncomingReactionPrompts place="roll" />
		<DamageBackLines />
		{#if game.user?.isGM}
			<LatchedMissButton />
		{/if}
		<RicochetLine />
	</div>
{/if}

<style lang="scss">
	.nimble-damage-chip__details {
		display: flex;
		flex: 1 0 100%;
		flex-direction: column;
		gap: 0.25rem;
		padding: 0.25rem 0;
	}
</style>
