<script lang="ts">
	import type { SpellCostActorLike } from '#types/spellCost.d.ts';
	import type { SpellIndexEntry } from '#utils/spell/getSpells.js';
	import type { OnlyCostOption } from '#types/components/LevelUpSpellCard.d.ts';

	import { createLevelUpSpellCardState } from '../../src/view/dialogs/components/levelUpHelper/LevelUpSpellCard.svelte.ts';

	let {
		spell,
		actor = {},
		onlyCostOptions = [],
		actorAfterLevelUp,
	}: {
		spell: SpellIndexEntry;
		actor?: SpellCostActorLike;
		onlyCostOptions?: OnlyCostOption[];
		actorAfterLevelUp?: unknown;
	} = $props();

	const state = createLevelUpSpellCardState(
		() => spell,
		() => actor,
		() => onlyCostOptions,
		() => actorAfterLevelUp,
	);

	const loaded = $derived(state.displayData !== null);
	const costLabel = $derived(state.displayData?.costLabel ?? '');
</script>

<div data-testid="loaded">{String(loaded)}</div>
<div data-testid="cost-label">{costLabel}</div>
