<script lang="ts">
	import type { IdentifierFieldProps } from '#types/components/IdentifierField.d.ts';

	import localize from '#utils/localize.js';

	let { identifier }: IdentifierFieldProps = $props();

	const uid = $props.id();
</script>

<input
	class="nimble-identifier-field"
	type="text"
	value={identifier}
	readonly
	aria-label={localize('NIMBLE.itemConfig.identifier')}
	aria-describedby="{uid}-hint"
/>

<small id="{uid}-hint" class="nimble-field__hint">
	{localize('NIMBLE.itemConfig.identifierHint')}
</small>

<style lang="scss">
	.nimble-identifier-field {
		opacity: 0.7;
	}

	.nimble-field__hint {
		display: block;
		margin-top: 0.25rem;
	}
</style>
