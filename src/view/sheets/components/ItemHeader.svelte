<script lang="ts">
	import type { ItemHeaderProps } from '#types/components/ItemHeader.d.ts';

	let { item, placeholder, shownName = null, readonly = false }: ItemHeaderProps = $props();
</script>

<div class="nimble-name-wrapper">
	<input
		class="nimble-heading"
		data-heading-variant="document"
		type="text"
		onchange={({ currentTarget }) => item.update({ name: currentTarget.value })}
		value={shownName ?? item.reactive.name}
		{readonly}
		{placeholder}
	/>
</div>

<style>
	.nimble-name-wrapper {
		grid-area: name;
		flex-grow: 1;
		height: fit-content;
	}
</style>
