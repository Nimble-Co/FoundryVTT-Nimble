<script>
	let { item, placeholder, shownName = null, readonly = false } = $props();
</script>

<div class="nimble-name-wrapper">
	<input
		class="nimble-heading"
		data-heading-variant="document"
		type="text"
		onchange={({ target }) => item.update({ name: target.value })}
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
