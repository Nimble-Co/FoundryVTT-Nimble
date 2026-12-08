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

<!-- The step editors are components of their own, so these rules are global. A nimble-effect-tree__
class marks the editors' own lists, items, hints and buttons, so the rules do not reach the same tags
inside other components. Each rule keeps the specificity of the scoped rule it replaces: Svelte
scopes only the first part of a selector, so the markers are in :where(). -->
<style lang="scss">
	.nimble-effect-tree {
		--tree-clr: #dfddd5;
		--tree-font-size: var(--nimble-sm-text);
		--tree-item-height: 2;
		--tree-offset: 0.375rem;
		--tree-thickness: 2px;
		--tree-style: solid;

		--nimble-heading-line-height: var(--tree-item-height);
		--nimble-heading-margin: 0 0.375rem;

		margin-block-start: 1.25rem;
	}

	.nimble-effect-tree :global(.nimble-field__label) {
		text-indent: 0;
	}

	.nimble-effect-tree :global(header) {
		display: flex;
		align-items: baseline;
	}

	.nimble-effect-tree :global(summary) {
		position: relative;
	}

	.nimble-effect-tree :global(summary *) {
		display: inline !important;
	}

	.nimble-effect-tree :global(ul:where(.nimble-effect-tree__list)) {
		display: grid;
		list-style: none;
		font-size: var(--tree-font-size);
		margin-block: 0.75rem 0;
	}

	.nimble-effect-tree :global(li:where(.nimble-effect-tree__item)) {
		line-height: var(--tree-item-height);
		padding-inline-start: var(--tree-offset);
		border-left: var(--tree-thickness) var(--tree-style) var(--tree-clr);
		position: relative;
		text-indent: 0.5rem;
		margin-bottom: 0;
		transform: translateY(-1px);
	}

	.nimble-effect-tree :global(li:where(.nimble-effect-tree__item):last-child) {
		border-color: transparent; /* hide (not remove!) border on last li element*/
	}

	.nimble-effect-tree
		:global(li:where(.nimble-effect-tree__item) span:where(.nimble-effect-tree__hint)) {
		display: block;
		font-size: var(--nimble-xs-text);
		font-weight: 200;
		opacity: 0.65;
		text-indent: 1rem;
	}

	.nimble-effect-tree :global(li:where(.nimble-effect-tree__item)::before) {
		content: '';
		position: absolute;
		top: calc(
			var(--tree-item-height) / 2 * -1 * var(--tree-font-size) + var(--tree-thickness) - 2.5px
		);
		left: calc(var(--tree-thickness) * -1 + 0.5px);
		width: calc(var(--tree-offset) + var(--tree-thickness) * 2);
		height: calc(var(--tree-item-height) * var(--tree-font-size));
		border-left: var(--tree-thickness) var(--tree-style) var(--tree-clr);
		border-bottom: var(--tree-thickness) var(--tree-style) var(--tree-clr);
	}

	:global(.nimble-effect-tree .nimble-effect-main-config) {
		--nimble-card-padding: 0.375rem;
		--nimble-heading-margin: 0;

		max-width: 22rem;
		width: fit-content;
		margin-block-end: 0;
		margin-inline-start: 1.25rem;
		padding-block-start: 0.5rem;
		padding-inline-start: 0.75rem;
		border-inline-start: var(--tree-thickness) var(--tree-style) var(--tree-clr);
	}

	:global(.nimble-effect-tree .nimble-effect-main-config--roll) {
		width: 100%;
	}

	:global(.nimble-effect-tree .nimble-effect-main-config--no-sub-config) {
		border-inline-start: 0;
		margin-inline-start: 0;
		padding-block-start: 0.25rem;
		margin-block-end: 0.25rem;
	}

	:global(.nimble-effect-tree .nimble-effect-main-config .nimble-card) {
		gap: 0;
		text-indent: 0;
	}

	:global(
		.nimble-effect-tree .nimble-effect-main-config .nimble-button:where(.nimble-effect-tree__button)
	) {
		--nimble-button-min-width: var(--input-height);
		--nimble-button-height: var(--input-height);

		align-self: end;
	}

	:global(.nimble-effect-tree textarea) {
		width: 100%;
		padding: 0.375rem;
		resize: none;
	}
</style>
