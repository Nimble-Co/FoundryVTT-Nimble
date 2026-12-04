<script lang="ts">
	import type { UserDamageLineProps } from '#types/components/UserDamageLine.d.ts';

	import { getContext, untrack } from 'svelte';
	import { mayActHere } from '#utils/chat/cardOperations.js';
	import localize from '#utils/localize.js';

	interface UserDamageCard {
		speaker?: unknown;
		cardRerolls?: { pendingKeep(): unknown };
		userDamage?(nodeId: string): { amount: number | null; taken: number | null } | null;
		applyUserDamage?(nodeId: string): Promise<void>;
	}

	let { node }: UserDamageLineProps = $props();

	const card = getContext<UserDamageCard | undefined>('messageDocument');
	// Not reactive: Foundry mounts a new card on each message update.
	const damage = untrack(() => card?.userDamage?.(node.id) ?? null);
	const user = untrack(() =>
		card?.speaker
			? (ChatMessage.getSpeakerActor(card.speaker as never) as {
					name?: string;
					isOwner?: boolean;
				} | null)
			: null,
	);
	const mayTake = mayActHere(user);
	const keepWaits = untrack(() => !!card?.cardRerolls?.pendingKeep());

	let tooltip = $derived.by(() => {
		if (damage?.taken !== null && damage?.taken !== undefined) return null;
		if (keepWaits) return localize('NIMBLE.chat.incomingReactions.keepFirst');
		if (damage?.amount === null) return localize('NIMBLE.chat.userDamage.noToken');
		return null;
	});
	let taken = $derived(damage?.taken ?? null);
</script>

{#if damage && mayTake}
	<button
		class="nimble-button nimble-user-damage"
		type="button"
		disabled={taken !== null || keepWaits || damage.amount === null}
		data-tooltip={tooltip}
		onclick={() => card?.applyUserDamage?.(node.id)}
	>
		{#if taken !== null}
			<i class="fa-solid fa-check" aria-hidden="true"></i>
			{localize('NIMBLE.chat.userDamage.taken', { amount: String(taken) })}
		{:else}
			<i class="fa-solid fa-heart-crack" aria-hidden="true"></i>
			{localize('NIMBLE.chat.userDamage.apply')}
		{/if}
	</button>
{:else if damage}
	<p class="nimble-user-damage__note">
		{localize('NIMBLE.chat.userDamage.yours', { name: user?.name ?? '' })}
	</p>
{/if}

<style lang="scss">
	.nimble-user-damage {
		margin-block-start: 0.375rem;
		width: 100%;

		&__note {
			margin: 0.25rem 0 0;
			font-size: var(--nimble-sm-text);
			color: var(--nimble-medium-text-color);
		}
	}
</style>
