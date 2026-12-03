<!--
@component
A list of options with a picture, a name and a short text. The player picks one.
-->
<script lang="ts">
	import type { PickListProps } from '#types/components/PickList.d.ts';

	let { label, options, picked, onpick }: PickListProps = $props();
</script>

<div class="picks" role="radiogroup" aria-label={label}>
	<span class="lb">{label}</span>
	{#each options as option (option.id)}
		{@const isPicked = picked === option.id}
		<button
			type="button"
			role="radio"
			class="pick"
			class:pick--picked={isPicked}
			aria-checked={isPicked}
			onclick={() => onpick(option.id)}
		>
			{#if option.img}<img src={option.img} alt="" />{/if}
			<span>
				<b>{option.name}</b>
				{#if option.info}<small>{option.info}</small>{/if}
			</span>
			{#if isPicked}<i class="pick__tick fa-solid fa-check" aria-hidden="true"></i>{/if}
		</button>
	{/each}
</div>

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
