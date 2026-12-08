<!--
@component
End transformation on the NPC sheet: a menu row above the Edit switch, or an icon in the narrow header (`compact`).
-->
<script lang="ts">
	import type { MonsterEndActorTransformProps } from '#types/components/actorSheets/MonsterEndActorTransform.d.ts';

	let { view, perform, compact = false }: MonsterEndActorTransformProps = $props();
</script>

<button
	type="button"
	class="nimble-u-reset-button end"
	class:compact
	aria-label={compact ? view.label : undefined}
	data-tooltip={view.hint}
	onclick={() => perform(view.intent)}
>
	<i class={view.icon}></i>{#if !compact}{view.label}{/if}
</button>

<style>
	.end {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-height: 26px;
		padding: 4px 7px;
		border-radius: 4px;
		font-size: 0.75rem;
		font-weight: 700;
		color: var(--nimble-bronze);
	}
	.end:hover {
		color: var(--nimble-ui-ink);
		background: var(--nimble-ui-hover);
	}
	i {
		width: 14px;
		text-align: center;
	}
	.compact {
		flex: none;
		justify-content: center;
		width: 28px;
		height: 28px;
		padding: 0;
		border: 1px solid var(--nimble-ui-ring);
		color: var(--nimble-ui-ink);
	}
	.compact:hover {
		border-color: var(--nimble-ui-highlight);
	}
</style>
