<!--
@component
The small window that asks which item a Use an Item step uses, when the creature has more than one.
-->
<script lang="ts">
	import type { StepItemWindowProps } from '#types/components/StepItemWindow.d.ts';
	import { untrack } from 'svelte';
	import localize from '#utils/localize.js';
	import PickList from './components/PickList.svelte';
	import RollWindow from './components/RollWindow.svelte';

	let { dialog, title, items }: StepItemWindowProps = $props();

	let picked = $state(untrack(() => items[0]?.id ?? ''));
</script>

<RollWindow
	{title}
	icon="fa-solid fa-share-from-square"
	rollIcon="fa-solid fa-share-from-square"
	rollLabel={localize('NIMBLE.useItemStep.window.use')}
	oncancel={() => dialog.close()}
	onroll={() => dialog.submitActivation(picked)}
>
	<PickList
		label={localize('NIMBLE.useItemStep.window.items')}
		options={items}
		{picked}
		onpick={(id) => (picked = id)}
	/>
</RollWindow>
