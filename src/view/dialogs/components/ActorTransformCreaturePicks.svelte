<!--
@component
The creatures that a use can turn its targets into. The player picks one for each transformation effect.
-->
<script lang="ts">
	import type { ActorTransformCreaturePicksProps } from '#types/components/ActorTransformCreaturePicks.d.ts';
	import localize from '#utils/localize.js';
	import PickList from './PickList.svelte';

	let { picks }: ActorTransformCreaturePicksProps = $props();
</script>

{#each picks.questions as question (question.nodeId)}
	<PickList
		label={localize('NIMBLE.transformation.transformInto')}
		options={question.options.map(({ uuid, name, img, info }) => ({ id: uuid, name, img, info }))}
		picked={picks.answers[question.nodeId] ?? ''}
		onpick={(uuid) => picks.pick(question.nodeId, uuid)}
	/>
{/each}
