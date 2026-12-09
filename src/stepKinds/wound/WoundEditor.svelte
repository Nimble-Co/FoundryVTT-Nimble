<script lang="ts">
	import type { StepEditorProps } from '#types/components/StepEditor.d.ts';
	import type { WoundNode } from '#types/effectTree.js';
	import { deleteEffectNode } from '#utils/treeManipulation/deleteEffectNode.js';
	import { updateEffectNode } from '#utils/treeManipulation/updateEffectNode.js';
	import TagGroup from '#view/components/TagGroup.svelte';
	import localize from '#utils/localize.js';
	import { getMoveRecipients } from '#view/sheets/pages/itemActivationEffectsConfigTabHelpers.js';

	let { node, document, effects }: StepEditorProps<WoundNode> = $props();

	const moveRecipients = getMoveRecipients();
</script>

<li class="nimble-effect-tree__item" data-node-id={node.id}>
	<header>
		<h4 class="nimble-heading" data-heading-variant="field">
			{localize('NIMBLE.activationEffects.wound')}
		</h4>

		<button
			class="nimble-button nimble-effect-tree__button"
			data-button-variant="icon"
			aria-label={localize('NIMBLE.activationEffects.woundNode.delete')}
			data-tooltip={localize('NIMBLE.activationEffects.woundNode.delete')}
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
			<label class="nimble-field" style="width: 100%;">
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.woundNode.amount')}
				</h5>
				<input
					type="number"
					min="1"
					step="1"
					value={node.amount}
					onchange={({ currentTarget }) =>
						updateEffectNode(
							document,
							effects,
							node,
							'amount',
							Math.max(1, Math.floor(Number(currentTarget.value)) || 1),
						)}
				/>
			</label>

			<div style="width: 100%;">
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.woundNode.recipient')}
				</h5>
				<TagGroup
					options={moveRecipients}
					selectedOptions={[node.recipient]}
					toggleOption={(value) => updateEffectNode(document, effects, node, 'recipient', value)}
				/>
			</div>
		</div>
	</div>
</li>
