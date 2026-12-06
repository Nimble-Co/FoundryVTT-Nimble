<script lang="ts">
	import type { Component } from 'svelte';
	import { setContext, untrack } from 'svelte';
	import { setStepChips } from '../stepChips.ts';

	let {
		component: Step,
		messageDocument = null,
		...props
	}: { component: Component<any>; messageDocument?: unknown; [key: string]: unknown } = $props();

	setContext(
		'messageDocument',
		untrack(() => messageDocument),
	);
	setStepChips();
</script>

<Step {...props} />
