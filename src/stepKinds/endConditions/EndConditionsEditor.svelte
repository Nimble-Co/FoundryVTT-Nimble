<script lang="ts">
	import type { StepEditorProps } from '#types/components/StepEditor.d.ts';
	import type { EndConditionsNode } from '#types/effectTree.js';
	import { deleteEffectNode } from '#utils/treeManipulation/deleteEffectNode.js';
	import { updateEffectNode } from '#utils/treeManipulation/updateEffectNode.js';
	import TagGroup from '#view/components/TagGroup.svelte';
	import localize from '#utils/localize.js';
	import {
		getEndableConditions,
		getEndConditionsWhich,
		getMoveRecipients,
		toggleInList,
	} from '#view/sheets/pages/itemActivationEffectsConfigTabHelpers.js';

	let { node, document, effects }: StepEditorProps<EndConditionsNode> = $props();

	const moveRecipients = getMoveRecipients();
	const endConditionsWhich = getEndConditionsWhich();
	const endableConditions = getEndableConditions();
</script>

<li class="nimble-effect-tree__item" data-node-id={node.id}>
	<header>
		<h4 class="nimble-heading" data-heading-variant="field">
			{localize('NIMBLE.activationEffects.endConditions')}
		</h4>

		<button
			class="nimble-button nimble-effect-tree__button"
			data-button-variant="icon"
			aria-label={localize('NIMBLE.activationEffects.endConditionsNode.delete')}
			data-tooltip={localize('NIMBLE.activationEffects.endConditionsNode.delete')}
			type="button"
			onclick={() => deleteEffectNode(document, effects, node.id)}
		>
			<i class="fa-solid fa-trash"></i>
		</button>
	</header>

	<div
		class="nimble-effect-main-config nimble-effect-main-config--no-sub-config"
		style="--nimble-card-width: 320px;"
	>
		<div class="nimble-config-block nimble-card">
			<div style="width: 100%;">
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.endConditionsNode.recipient')}
				</h5>
				<TagGroup
					options={moveRecipients}
					selectedOptions={[node.recipient]}
					toggleOption={(value) => updateEffectNode(document, effects, node, 'recipient', value)}
				/>
			</div>

			<div style="width: 100%;">
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.endConditionsNode.which')}
				</h5>
				<TagGroup
					options={endConditionsWhich}
					selectedOptions={[node.which]}
					toggleOption={(value) => updateEffectNode(document, effects, node, 'which', value)}
				/>
			</div>

			{#if node.which === 'listed'}
				<div style="width: 100%;">
					<TagGroup
						options={endableConditions}
						selectedOptions={node.conditions ?? []}
						toggleOption={(value) =>
							updateEffectNode(
								document,
								effects,
								node,
								'conditions',
								toggleInList(node.conditions ?? [], String(value)),
							)}
					/>
				</div>
			{/if}
		</div>
	</div>
</li>
