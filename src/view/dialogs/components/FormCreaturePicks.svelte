<!--
@component
The creatures that a use can turn its targets into. The player picks one for each transformation effect.
-->
<script lang="ts">
	import type { FormCreaturePicksProps } from '#types/components/FormCreaturePicks.d.ts';
	import localize from '#utils/localize.js';

	let { picks }: FormCreaturePicksProps = $props();
</script>

{#each picks.questions as question (question.nodeId)}
	<div class="picks" role="radiogroup" aria-label={localize('NIMBLE.transformation.transformInto')}>
		<span class="lb">{localize('NIMBLE.transformation.transformInto')}</span>
		{#each question.options as option (option.uuid)}
			{@const picked = picks.answers[question.nodeId] === option.uuid}
			<button
				type="button"
				role="radio"
				class="pick"
				class:pick--picked={picked}
				aria-checked={picked}
				onclick={() => picks.pick(question.nodeId, option.uuid)}
			>
				{#if option.img}<img src={option.img} alt="" />{/if}
				<span>
					<b>{option.name}</b>
					<small>{option.info}</small>
				</span>
				{#if picked}<i class="pick__tick fa-solid fa-check" aria-hidden="true"></i>{/if}
			</button>
		{/each}
	</div>
{/each}

<style lang="scss">
	.picks {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.pick {
		display: flex;
		align-items: center;
		justify-content: flex-start;
		gap: 8px;
		width: 100%;
		height: auto;
		padding: 4px 8px;
		border: 1px solid var(--nimble-ui-ring);
		border-radius: 4px;
		background: none;
		text-align: start;
		font-size: 0.812rem;
		line-height: 1.25;
		color: var(--nimble-ui-ink);

		&:hover {
			border-color: var(--nimble-ui-highlight);
		}

		&--picked {
			border-color: var(--nimble-ui-highlight);
			background: var(--nimble-ui-soft);
		}

		img {
			flex: none;
			width: 32px;
			height: 32px;
			border: none;
			border-radius: 4px;
			object-fit: cover;
		}

		&__tick {
			margin-inline-start: auto;
			color: var(--nimble-ui-highlight);
		}

		small {
			display: block;
			font-size: 0.75rem;
			font-weight: 500;
			color: var(--nimble-ui-ink-muted);
		}
	}
</style>
