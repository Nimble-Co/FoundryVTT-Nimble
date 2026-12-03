<!--
@component
The small window that asks which creature a use turns its targets into, and which features to choose it gives,
when the use has no other window.
-->
<script lang="ts">
	import type { FormCreatureWindowProps } from '#types/components/FormCreatureWindow.d.ts';
	import { untrack } from 'svelte';
	import localize from '#utils/localize.js';
	import { TRANSFORM } from '#utils/transformation/transformControls.js';
	import { createCreaturePicksState } from './components/creaturePicksState.svelte.ts';
	import { createFeaturePicksState } from './components/featurePicksState.svelte.ts';
	import FormCreaturePicks from './components/FormCreaturePicks.svelte';
	import FormFeaturePicks from './components/FormFeaturePicks.svelte';
	import RollWindow from './components/RollWindow.svelte';

	let { dialog, title, questions }: FormCreatureWindowProps = $props();

	const picks = createCreaturePicksState(untrack(() => questions));
	const featurePicks = createFeaturePicksState(untrack(() => questions));
</script>

<RollWindow
	{title}
	icon={TRANSFORM.icon}
	rollIcon={TRANSFORM.icon}
	rollLabel={localize(TRANSFORM.label)}
	oncancel={() => dialog.close()}
	onroll={() => dialog.submitActivation({ ...picks.submitted, ...featurePicks.submitted })}
>
	<FormCreaturePicks {picks} />
	<FormFeaturePicks picks={featurePicks} />
</RollWindow>
