<!--
@component
Roll Initiative until the combatant has rolled: it rolls in combat, adds the hero first when the auto-add setting is on,
and rolls to chat out of combat. It waits while a roll is on its way.
-->
<script lang="ts">
	import type { HeroInitiativeProps } from '#types/components/actorSheets/HeroInitiative.d.ts';
	import RollModeMark from '#view/actorSheets/parts/RollModeMark.svelte';

	let { initiative, editing, perform }: HeroInitiativeProps = $props();
</script>

{#if initiative}
	<button
		type="button"
		class="nimble-u-reset-button initiative"
		aria-busy={!initiative.intent}
		disabled={editing || !initiative.intent}
		onclick={() => initiative?.intent && perform(initiative.intent)}
	>
		<i class="fa-solid fa-dice-d20"></i>{initiative.label}
		<span class="mod">{initiative.mod}<RollModeMark mode={initiative.rollMode} /></span>
	</button>
{/if}

<style>
	.initiative {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 7px;
		height: 34px;
		border-radius: 4px;
		background: var(--nimble-crimson);
		font-size: 0.813rem;
		font-weight: 800;
		color: var(--nimble-ui-fill-ink);
	}
	.initiative:hover {
		filter: brightness(1.15);
	}
	.mod {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 0 5px;
		border-radius: 3px;
		background: var(--nimble-ui-scrim-soft);
	}
	.initiative:disabled {
		opacity: 0.4;
		filter: saturate(0.35);
		pointer-events: none;
	}
</style>
