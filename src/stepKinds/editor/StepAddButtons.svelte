<script>
	import { createEffectNode } from '#utils/treeManipulation/createEffectNode.js';
	import TagGroup from '#view/components/TagGroup.svelte';
	import { getNodeOptions } from '#view/sheets/pages/itemActivationEffectsConfigTabHelpers.js';

	let { node = null, context = null, document, effects } = $props();
</script>

<!-- Hidden until the add button in the header just before it shows it (showStepAddButtons). -->
<div style="display: none; margin-bottom: 0.25rem;">
	<TagGroup
		options={getNodeOptions(node)}
		toggleOption={(nodeType, event) =>
			createEffectNode(document, effects, nodeType, event, context)}
	/>
</div>
