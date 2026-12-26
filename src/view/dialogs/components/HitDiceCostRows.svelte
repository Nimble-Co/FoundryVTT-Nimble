<!--
@component
The Hit Dice a use spends: one stepper row for each die size the hero has, with a hint when the
size holds temporary dice.
-->
<script lang="ts">
	import type { HitDiceCostRowsProps } from '#types/components/HitDiceCostRows.d.ts';
	import localize from '#utils/localize.js';
	import AmountStepper from './AmountStepper.svelte';

	let { costs, onadjust, onset }: HitDiceCostRowsProps = $props();

	const WORDS = 'NIMBLE.activationDialog.hitDiceCost';
</script>

{#each costs as cost (cost.id)}
	<div class="nimble-hit-dice-cost">
		<h5 class="lb">{localize(`${WORDS}.heading`)}</h5>
		{#each cost.rows as row (row.key)}
			{@const label = localize(`${WORDS}.label`, { size: String(row.size) })}
			<AmountStepper
				{label}
				value={row.amount}
				minimum={row.minimum}
				limit={row.limit}
				shown={row.have}
				words={{
					decrement: localize('NIMBLE.activationDialog.resourceCost.decrement', { label }),
					increment: localize('NIMBLE.activationDialog.resourceCost.increment', { label }),
					amount: label,
				}}
				onadjust={(delta) => onadjust(row.key, delta)}
				onset={(value) => onset(row.key, value)}
			/>
			{#if row.temporary > 0}
				<p class="nimble-hit-dice-cost__hint">
					{localize(`${WORDS}.${row.temporary === 1 ? 'temporaryOne' : 'temporaryMany'}`, {
						count: String(row.temporary),
					})}
				</p>
			{/if}
		{/each}
	</div>
{/each}

<style lang="scss">
	.nimble-hit-dice-cost {
		display: flex;
		flex-direction: column;
		gap: 6px;

		&__hint {
			margin: 0;
			font-size: 0.75rem;
			color: var(--nimble-ui-ink-muted);
		}
	}
</style>
