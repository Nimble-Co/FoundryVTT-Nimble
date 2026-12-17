<script lang="ts">
	import type { ObjectIdentificationConfigProps } from '#types/components/ObjectIdentificationConfig.d.ts';

	import localize from '#utils/localize.js';

	let { item }: ObjectIdentificationConfigProps = $props();

	/** A blank name would leave the chat card with no heading, so it goes back to the default. */
	function updateUnidentifiedName(input: HTMLInputElement) {
		const name = input.value.trim() || item.system.schema.fields.unidentifiedName.initial;
		input.value = name as string;
		item.update({ 'system.unidentifiedName': name } as never);
	}
</script>

<div>
	<header class="nimble-section-header">
		<h3 class="nimble-heading" data-heading-variant="section">
			{localize('NIMBLE.objectSheet.identification')}
		</h3>
	</header>

	<label class="nimble-field">
		<input
			type="checkbox"
			checked={item.reactive.system.identified}
			onchange={({ currentTarget }) =>
				item.update({ 'system.identified': currentTarget.checked } as never)}
		/>

		<span class="nimble-heading nimble-field__label" data-heading-variant="field">
			{localize('NIMBLE.objectSheet.identified')}

			<i
				class="nimble-field__hint-icon fa-solid fa-circle-info"
				data-tooltip={localize('NIMBLE.objectSheet.identifiedHint')}
				data-tooltip-direction="UP"
			></i>
		</span>
	</label>

	<label class="nimble-field nimble-field--column">
		<span class="nimble-heading" data-heading-variant="field">
			{localize('NIMBLE.objectSheet.unidentifiedName')}
		</span>

		<input
			type="text"
			value={item.reactive.system.unidentifiedName}
			onchange={({ currentTarget }) => updateUnidentifiedName(currentTarget)}
		/>
	</label>
</div>
