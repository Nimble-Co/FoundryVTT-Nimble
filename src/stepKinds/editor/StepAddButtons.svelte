<script lang="ts">
	import type { StepAddButtonsProps } from '#types/components/StepEditor.d.ts';
	import { createEffectNode } from '#utils/treeManipulation/createEffectNode.js';
	import TagGroup from '#view/components/TagGroup.svelte';
	import { getNodeOptions } from '#view/sheets/pages/itemActivationEffectsConfigTabHelpers.js';

	let { node = null, context = null, document, effects }: StepAddButtonsProps = $props();
</script>

<!-- Hidden until the add button in the header just before it shows it (showStepAddButtons). -->
<div style="display: none; margin-bottom: 0.25rem;">
	<TagGroup
		options={getNodeOptions(node)}
		selectedOptions={[]}
		toggleOption={(nodeType, event) =>
			createEffectNode(document, effects, String(nodeType), event, context)}
	/>
</div>
