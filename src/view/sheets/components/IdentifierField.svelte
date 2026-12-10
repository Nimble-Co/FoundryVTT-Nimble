<script lang="ts">
	import type { IdentifierFieldProps } from '#types/components/IdentifierField.d.ts';

	import { identifierFromName } from '#utils/documents/identifierFromName.js';
	import localize from '#utils/localize.js';

	let { item }: IdentifierFieldProps = $props();

	const uid = $props.id();

	const stored = $derived(
		(item.reactive._source.system as { identifier?: string }).identifier ?? '',
	);
	const fromName = $derived(identifierFromName(item.reactive.name ?? ''));

	function save(event: Event & { currentTarget: HTMLInputElement }) {
		const typed = event.currentTarget.value.trim();
		const next = typed ? identifierFromName(typed) : '';

		event.currentTarget.value = next;
		item.update({ 'system.identifier': next } as never);
	}
</script>

<input
	class="nimble-identifier-field"
	type="text"
	value={stored}
	placeholder={fromName}
	onchange={save}
	aria-label={localize('NIMBLE.itemConfig.identifier')}
	aria-describedby="{uid}-hint"
/>

<small id="{uid}-hint" class="nimble-field__hint">
	{localize('NIMBLE.itemConfig.identifierHint')}
</small>

<style lang="scss">
	:global(.system-nimble .nimble-window) input.nimble-identifier-field::placeholder {
		color: var(--nimble-ui-ink-dim);
	}

	.nimble-field__hint {
		display: block;
		margin-top: 0.25rem;
	}
</style>
