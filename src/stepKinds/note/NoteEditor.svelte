<script lang="ts">
	import type { StepEditorProps } from '#types/components/StepEditor.d.ts';
	import type { TextNode } from '#types/effectTree.js';
	import { deleteEffectNode } from '#utils/treeManipulation/deleteEffectNode.js';
	import { updateEffectNode } from '#utils/treeManipulation/updateEffectNode.js';
	import TagGroup from '#view/components/TagGroup.svelte';
	import localize from '#utils/localize.js';
	import { getNoteTypes } from '#view/sheets/pages/itemActivationEffectsConfigTabHelpers.js';

	let { node, document, effects }: StepEditorProps<TextNode> = $props();

	const noteTypes = getNoteTypes();
</script>

<li class="nimble-effect-tree__item" data-node-id={node.id}>
	<header>
		<h4 class="nimble-heading" data-heading-variant="field">
			{localize('NIMBLE.activationEffects.note')}
		</h4>

		<button
			class="nimble-button nimble-effect-tree__button"
			data-button-variant="icon"
			aria-label={localize('NIMBLE.activationEffects.deleteNote')}
			data-tooltip={localize('NIMBLE.activationEffects.deleteNote')}
			type="button"
			onclick={() => deleteEffectNode(document, effects, node.id)}
		>
			<i class="fa-solid fa-trash"></i>
		</button>
	</header>

	<div
		class="nimble-effect-main-config nimble-effect-main-config--no-sub-config"
		style="--nimble-card-width: 275px;"
	>
		<div class="nimble-config-block nimble-card">
			<textarea
				rows="3"
				onchange={({ currentTarget }) =>
					updateEffectNode(document, effects, node, 'text', currentTarget.value)}
				value={node.text}
			></textarea>

			<div style="width: 100%; flex-grow: 1;">
				<header class="nimble-header">
					<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.activationEffects.noteType')}
					</h5>
				</header>

				<TagGroup
					options={noteTypes}
					selectedOptions={[node.noteType]}
					toggleOption={(value) => updateEffectNode(document, effects, node, 'noteType', value)}
				/>
			</div>
		</div>
	</div>
</li>
