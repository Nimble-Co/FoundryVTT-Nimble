<script lang="ts">
	import HealingEditor from '../HealingEditor.svelte';

	let { document, effects } = $props();
</script>

<HealingEditor node={effects[0]} {document} {effects} />
