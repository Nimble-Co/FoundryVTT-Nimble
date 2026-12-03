<!--
@component
The small window that asks which creature a use turns its targets into, when the use has no other window.
-->
<script lang="ts">
	import type { FormCreatureWindowProps } from '#types/components/FormCreaturePicks.d.ts';
	import { untrack } from 'svelte';
	import localize from '#utils/localize.js';
	import { TRANSFORM } from '#utils/transformation/transformControls.js';
	import FormCreaturePicks from '#view/components/transformation/FormCreaturePicks.svelte';
	import { firstPicks } from '#view/components/transformation/firstPicks.js';
	import RollWindow from './components/RollWindow.svelte';

	let { dialog, title, questions }: FormCreatureWindowProps = $props();

	let picks = $state(untrack(() => firstPicks(questions)));
</script>

<RollWindow
	{title}
	icon={TRANSFORM.icon}
	rollIcon={TRANSFORM.icon}
	rollLabel={localize(TRANSFORM.label)}
	oncancel={() => dialog.close()}
	onroll={() => dialog.submitActivation($state.snapshot(picks))}
>
	<FormCreaturePicks {questions} {picks} onpick={(nodeId, uuid) => (picks[nodeId] = uuid)} />
</RollWindow>
