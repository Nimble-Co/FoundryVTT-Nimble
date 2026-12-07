<script lang="ts">
	import type { UserDamageState } from '#documents/chatMessage/cardDamage.ts';
	import type { UserDamageLineProps } from '#types/components/UserDamageLine.d.ts';

	import { getContext, untrack } from 'svelte';
	import localize from '#utils/localize.js';

	interface UserDamageCard {
		cardDamage?: { userDamage(nodeId: string): UserDamageState | null };
		applyUserDamage?(nodeId: string): Promise<void>;
	}

	let { node }: UserDamageLineProps = $props();

	const card = getContext<UserDamageCard | undefined>('messageDocument');
	// Not reactive: Foundry mounts a new card on each message update.
	const damage = untrack(() => card?.cardDamage?.userDamage(node.id) ?? null);

	let tooltip = $derived.by(() => {
		if (!damage || damage.taken !== null) return null;
		if (damage.waits) return localize('NIMBLE.chat.incomingReactions.keepFirst');
		if (damage.amount === null) return localize('NIMBLE.chat.userDamage.noToken');
		return null;
	});
</script>

{#if damage?.mayTake}
	<button
		class="nimble-button nimble-user-damage"
		type="button"
		disabled={damage.taken !== null || damage.waits || damage.amount === null}
		data-tooltip={tooltip}
		onclick={() => card?.applyUserDamage?.(node.id)}
	>
		{#if damage.taken !== null}
			<i class="fa-solid fa-check" aria-hidden="true"></i>
			{localize('NIMBLE.chat.userDamage.taken', { amount: String(damage.taken) })}
		{:else}
			<i class="fa-solid fa-heart-crack" aria-hidden="true"></i>
			{localize('NIMBLE.chat.userDamage.apply')}
		{/if}
	</button>
{:else if damage}
	<p class="nimble-user-damage__note">
		{localize('NIMBLE.chat.userDamage.yours', { name: damage.userName })}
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
