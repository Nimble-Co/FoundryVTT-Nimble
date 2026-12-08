<!--
@component
The features to choose of a use that transforms: for each Form that has them, a tick for each feature with its
name and text. At the limit the others are greyed until the player unticks one.
-->
<script lang="ts">
	import type { ActorTransformFeaturePicksProps } from '#types/components/ActorTransformFeaturePicks.d.ts';

	let { picks }: ActorTransformFeaturePicksProps = $props();
</script>

{#each picks.questions as question (question.nodeId)}
	<fieldset class="features">
		<legend class="head">
			<span class="heading">{question.features.heading}</span>
			<span class="limit">{picks.limitText(question)}</span>
		</legend>
		{#each question.features.options as option (option.uuid)}
			{@const chosen = picks.isChosen(question.nodeId, option.uuid)}
			{@const greyed = picks.isGreyed(question.nodeId, option.uuid)}
			<label class="feature" class:feature--chosen={chosen} class:feature--greyed={greyed}>
				<input
					type="checkbox"
					checked={chosen}
					disabled={greyed}
					onchange={() => picks.toggle(question.nodeId, option.uuid)}
				/>
				{#if option.img}<img src={option.img} alt="" />{/if}
				<span class="text">
					<b>{option.name}</b>
					{#if option.text}<small>{option.text}</small>{/if}
				</span>
			</label>
		{/each}
	</fieldset>
{/each}

<style lang="scss">
	.features {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 8px;
		width: 100%;
		margin-bottom: 2px;
		padding: 0;
	}

	.heading {
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--nimble-ui-ink-muted);
	}

	.limit {
		font-size: 0.812rem;
		font-weight: 700;
		color: var(--nimble-ui-ink);
	}

	.feature {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		min-width: 0;
		padding: 6px 8px;
		border: 1px solid var(--nimble-ui-ring);
		border-radius: 4px;
		font-size: 0.812rem;
		line-height: 1.25;
		color: var(--nimble-ui-ink);
		cursor: pointer;

		&:hover:not(.feature--greyed) {
			border-color: var(--nimble-ui-highlight);
		}

		&--chosen {
			border-color: var(--nimble-ui-highlight);
		}

		&--greyed {
			opacity: 0.5;
			cursor: default;
		}

		input {
			flex: none;
			margin: 6px 0 0;
		}

		img {
			flex: none;
			width: 32px;
			height: 32px;
			border: none;
			border-radius: 4px;
			object-fit: cover;
		}
	}

	.text {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;

		small {
			display: -webkit-box;
			overflow: hidden;
			-webkit-box-orient: vertical;
			-webkit-line-clamp: 2;
			line-clamp: 2;
			font-size: 0.75rem;
			font-weight: 500;
			color: var(--nimble-ui-ink-muted);
		}
	}
</style>
