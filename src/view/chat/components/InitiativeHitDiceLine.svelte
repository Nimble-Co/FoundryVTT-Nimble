<script lang="ts">
	import type { InitiativeHitDiceLineProps } from '#types/components/InitiativeHitDiceLine.d.ts';

	import localize from '#utils/localize.js';
	import { canActOnCard, runCardAction } from '#utils/chat/cardActions.js';

	let { messageDocument }: InitiativeHitDiceLineProps = $props();

	const onCard = $derived(messageDocument.reactive?.system?.initiativeHitDice ?? null);
	const canAct = $derived(
		canActOnCard(
			messageDocument as never,
			fromUuidSync(messageDocument.system.actorUuid as never) as never,
		),
	);
	let busy = $state(false);

	async function give() {
		if (busy) return;
		busy = true;
		try {
			await runCardAction(messageDocument as never, { name: 'initiativeHitDiceGive' });
		} finally {
			busy = false;
		}
	}
</script>

{#if onCard && onCard.count > 0}
	<div class="nimble-initiative-hit-dice-line">
		<p class="nimble-initiative-hit-dice-line__total">
			<i class="fa-solid fa-dice-d20" aria-hidden="true"></i>
			{localize('NIMBLE.chat.initiative.initiativeHitDice', {
				feature: onCard.feature,
				count: String(onCard.count),
				size: String(onCard.dieSize),
			})}
		</p>
		{#if !onCard.given && canAct}
			<div class="nimble-initiative-hit-dice-line__rows">
				<button class="nimble-button" type="button" disabled={busy} onclick={give}>
					{localize('NIMBLE.chat.initiative.initiativeHitDiceGive')}
				</button>
			</div>
		{/if}
	</div>
{/if}

<style lang="scss">
	.nimble-initiative-hit-dice-line {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		margin-top: 0.25rem;
		font-size: var(--nimble-sm-text);

		&__total {
			margin: 0;
			font-weight: 600;
		}

		&__rows {
			display: flex;
			flex-wrap: wrap;
			gap: 0.25rem;
		}
	}
</style>
