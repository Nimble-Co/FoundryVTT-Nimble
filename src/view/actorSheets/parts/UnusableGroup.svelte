<!--
@component
The group at the bottom of a tab with what the actor cannot use while transformed: UNUSABLE WHILE TRANSFORMED, 9 features.
It starts closed in each Form. Its heading is the button that opens it, with the arrow of a closed row turned to the right.
-->
<script lang="ts">
	import type { UnusableGroupProps } from '#types/components/actorSheets/UnusableGroup.d.ts';
	import { toggleGroup } from '../shared/sheetUiState.ts';

	let { group, ui, children }: UnusableGroupProps = $props();

	const uid = $props.id();
	const open = $derived(ui.openGroups.includes(group.id));
</script>

<section class="unusable">
	<div class="head" role="heading" aria-level="3">
		<button
			type="button"
			class="nimble-u-reset-button toggle"
			aria-expanded={open}
			aria-controls="{uid}-rows"
			onclick={() => toggleGroup(ui, group.id)}
		>
			<i class="fa-solid fa-chevron-right ch" aria-hidden="true"></i>
			<span class="label">{group.label}</span>
			<small>{group.note}</small>
		</button>
	</div>
	<div id="{uid}-rows" hidden={!open}>
		{#if open}{@render children()}{/if}
	</div>
</section>

<style>
	.unusable {
		margin: 8px 0;
	}
	.head {
		padding-bottom: 3px;
		border-bottom: 1px solid var(--nimble-ui-soft);
		margin-bottom: 4px;
	}
	.toggle {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 24px;
		padding: 0 4px 0 2px;
		border-radius: 4px;
		font-size: 0.688rem;
		font-weight: 900;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--nimble-ui-ink-dim);
		text-align: left;
		transition: background-color 0.14s cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.toggle:hover {
		background: var(--nimble-ui-hover);
	}
	.toggle:focus-visible {
		outline: 2px solid var(--nimble-ui-focus);
		outline-offset: 1px;
	}
	.ch {
		flex: none;
		width: 10px;
		font-size: 0.625rem;
		transition: transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.toggle[aria-expanded='true'] .ch {
		transform: rotate(90deg);
	}
	small {
		font-size: 0.75rem;
		font-weight: 600;
		letter-spacing: 0;
		text-transform: none;
		color: var(--nimble-ui-ink-muted);
	}
	@media (prefers-reduced-motion: reduce) {
		.toggle,
		.ch {
			transition: none;
		}
	}
</style>
