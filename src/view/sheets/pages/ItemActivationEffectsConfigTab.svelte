<script>
	import { getContext, setContext } from 'svelte';
	import localize from '#utils/localize.js';
	import { stepEditorComponent } from '#stepKinds/stepEditors.js';
	import StepAddButtons from '#stepKinds/editor/StepAddButtons.svelte';
	import { showStepAddButtons } from '#stepKinds/editor/showStepAddButtons.js';

	// The damage and save editors render their child steps, but cannot import the registry that imports them.
	setContext('stepEditorComponent', stepEditorComponent);

	let document = getContext('document');

	let effects = $derived(document.reactive.system.activation.effects);
</script>

<section>
	<header class="nimble-section-header">
		<h3 class="nimble-heading" data-heading-variant="section">
			{localize('NIMBLE.activationEffects.onUse')}
		</h3>

		<button
			class="nimble-button"
			data-button-variant="icon"
			aria-label={localize('NIMBLE.activationEffects.addEffect')}
			data-tooltip={localize('NIMBLE.activationEffects.addEffect')}
			onclick={showStepAddButtons}
		>
			<i class="fa-solid fa-square-plus"></i>
		</button>
	</header>

	<StepAddButtons {document} {effects} />

	<section class="nimble-effect-tree">
		<ul class="nimble-effect-tree__list">
			{#each effects as node}
				{@const Editor = stepEditorComponent(node?.type)}
				{#if Editor}<Editor {node} {document} {effects} />{/if}
			{/each}
		</ul>
	</section>
</section>
