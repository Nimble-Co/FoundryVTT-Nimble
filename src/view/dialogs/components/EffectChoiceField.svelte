<!--
@component
What a use that attacks or heals does this time. The player picks one of its root effects, and only that one rolls.
-->
<script lang="ts">
	import type { EffectChoiceFieldProps } from '#types/components/EffectChoiceField.d.ts';
	import localize from '#utils/localize.js';

	let { choices, picked = $bindable(null) }: EffectChoiceFieldProps = $props();

	const title = localize('NIMBLE.activation.effectChoice.title');
</script>

{#if choices.length > 0}
	<div class="effect-choice" role="radiogroup" aria-label={title}>
		<span class="lb">{title}</span>
		{#each choices as choice (choice.id)}
			<label class="check">
				<input
					type="radio"
					name="nimble-effect-choice"
					value={choice.id}
					checked={picked === choice.id}
					onchange={() => {
						picked = choice.id;
					}}
				/>
				<span>{choice.label}</span>
			</label>
		{/each}
	</div>
{/if}

<style lang="scss">
	.effect-choice {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
</style>
