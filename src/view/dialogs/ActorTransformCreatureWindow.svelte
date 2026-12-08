<!--
@component
The small window that asks which creature a use turns its targets into, and which features to choose it gives,
when the use has no other window.
-->
<script lang="ts">
	import type { ActorTransformCreatureWindowProps } from '#types/components/ActorTransformCreatureWindow.d.ts';
	import { untrack } from 'svelte';
	import localize from '#utils/localize.js';
	import { ACTOR_TRANSFORM } from '#utils/actorTransformation/actorTransformControls.js';
	import { createCreaturePicksState } from './components/creaturePicksState.svelte.ts';
	import { createFeaturePicksState } from './components/featurePicksState.svelte.ts';
	import ActorTransformCreaturePicks from './components/ActorTransformCreaturePicks.svelte';
	import ActorTransformFeaturePicks from './components/ActorTransformFeaturePicks.svelte';
	import RollWindow from './components/RollWindow.svelte';

	let { dialog, title, questions }: ActorTransformCreatureWindowProps = $props();

	const picks = createCreaturePicksState(untrack(() => questions));
	const featurePicks = createFeaturePicksState(untrack(() => questions));
</script>

<RollWindow
	{title}
	icon={ACTOR_TRANSFORM.icon}
	rollIcon={ACTOR_TRANSFORM.icon}
	rollLabel={localize(ACTOR_TRANSFORM.label)}
	oncancel={() => dialog.close()}
	onroll={() => dialog.submitActivation({ ...picks.submitted, ...featurePicks.submitted })}
>
	<ActorTransformCreaturePicks {picks} />
	<ActorTransformFeaturePicks picks={featurePicks} />
</RollWindow>
