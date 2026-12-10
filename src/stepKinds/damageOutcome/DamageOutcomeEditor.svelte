<script lang="ts">
	import type { StepEditorProps } from '#types/components/StepEditor.d.ts';
	import type { DamageOutcomeNode } from '#types/effectTree.js';
	import { deleteEffectNode } from '#utils/treeManipulation/deleteEffectNode.js';
	import { updateEffectNode } from '#utils/treeManipulation/updateEffectNode.js';
	import TagGroup from '#view/components/TagGroup.svelte';
	import localize from '#utils/localize.js';
	import {
		getDamageOutcomes,
		getDamageOutcomeRecipients,
		hasWhoTakesIt,
	} from '#view/sheets/pages/itemActivationEffectsConfigTabHelpers.js';

	let { node, parentNode = null, document, effects }: StepEditorProps<DamageOutcomeNode> = $props();

	const damageOutcomes = getDamageOutcomes();
	const damageOutcomeRecipients = getDamageOutcomeRecipients();
</script>

<li class="nimble-effect-tree__item" data-node-id={node.id}>
	<header>
		<h4 class="nimble-heading" data-heading-variant="field">
			{localize('NIMBLE.activationEffects.damageOutcome')}
		</h4>

		<button
			class="nimble-button nimble-effect-tree__button"
			data-button-variant="icon"
			aria-label={localize('NIMBLE.activationEffects.deleteDamageOutcome')}
			data-tooltip={localize('NIMBLE.activationEffects.deleteDamageOutcome')}
			type="button"
			onclick={() => deleteEffectNode(document, effects, node.id)}
		>
			<i class="fa-solid fa-trash"></i>
		</button>
	</header>

	<div class="nimble-effect-main-config nimble-effect-main-config--no-sub-config">
		<div class="nimble-config-block nimble-card">
			<label class="nimble-field" style="gap: 0;" data-field-variant="stacked">
				{#if parentNode?.type === 'savingThrow'}
					<header>
						<h4 class="nimble-heading" data-heading-variant="field">
							{localize('NIMBLE.activationEffects.damageOutcome')}
						</h4>
					</header>
				{/if}

				<select
					onchange={({ currentTarget }) =>
						updateEffectNode(document, effects, node, 'outcome', currentTarget.value)}
				>
					{#each damageOutcomes as { value, label }}
						<option {value} selected={value === node.outcome}>
							{label}
						</option>
					{/each}
				</select>
			</label>

			{#if hasWhoTakesIt(parentNode)}
				<div style="width: 100%;">
					<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.activationEffects.damageOutcomeNode.recipient')}
					</h5>
					<TagGroup
						options={damageOutcomeRecipients}
						selectedOptions={[node.recipient === 'self' ? 'self' : 'targets']}
						toggleOption={(value) =>
							updateEffectNode(
								document,
								effects,
								node,
								'recipient',
								value === 'self' ? 'self' : null,
							)}
					/>
				</div>
			{/if}
		</div>
	</div>
</li>
