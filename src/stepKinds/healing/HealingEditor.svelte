<script>
	import { deleteEffectNode } from '#utils/treeManipulation/deleteEffectNode.js';
	import { updateEffectNode } from '#utils/treeManipulation/updateEffectNode.js';
	import TagGroup from '#view/components/TagGroup.svelte';
	import localize from '#utils/localize.js';
	import {
		getDispositionOptions,
		getSelfAppliesOptions,
	} from '#view/sheets/pages/itemActivationEffectsConfigTabHelpers.js';

	let { node, document, effects } = $props();
	const { healingTypes } = CONFIG.NIMBLE;

	const dispositionOptions = getDispositionOptions();
	const selfAppliesOptions = getSelfAppliesOptions();
</script>

<li class="nimble-effect-tree__item" data-node-id={node.id}>
	<header>
		<h4 class="nimble-heading" data-heading-variant="field">
			{localize('NIMBLE.activationEffects.healing')}
		</h4>

		<button
			class="nimble-button nimble-effect-tree__button"
			data-button-variant="icon"
			aria-label={localize('NIMBLE.activationEffects.deleteHealing')}
			data-tooltip={localize('NIMBLE.activationEffects.deleteHealing')}
			type="button"
			onclick={() => deleteEffectNode(document, effects, node.id)}
		>
			<i class="fa-solid fa-trash"></i>
		</button>
	</header>

	<div class="nimble-effect-main-config nimble-effect-main-config--no-sub-config">
		<div class="nimble-config-block nimble-card">
			<div style="display: flex; gap: 0.5rem; width: 100%;">
				<label style="width: 100%; flex-grow: 1;">
					<header class="nimble-header">
						<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
							{localize('NIMBLE.activationEffects.rollFormula')}
						</h5>
					</header>

					<input
						type="text"
						value={node.formula}
						onchange={({ target }) =>
							updateEffectNode(document, effects, node, 'formula', target.value)}
					/>
				</label>

				<!-- <button
                        class="nimble-button nimble-effect-tree__button"
                        data-button-variant="basic"
                        data-tooltip="Configure Damage Scaling"
                        aria-label="Configure Damage Scaling"
                        type="button"
                    >
                        <i
                            class="nimble-button__icon fa-solid fa-arrow-up-right-dots"
                        ></i>
                    </button> -->

				<label>
					<header class="nimble-header" style="padding-inline-end: 0.5rem;">
						<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
							{localize('NIMBLE.activationEffects.healingType')}
						</h5>
					</header>

					<select
						onchange={({ target }) =>
							updateEffectNode(document, effects, node, 'healingType', target.value)}
					>
						{#each Object.entries(healingTypes) as [value, label]}
							<option {value} selected={value === node.healingType}>{label}</option>
						{/each}
					</select>
				</label>

				<label>
					<header class="nimble-header" style="padding-inline-end: 0.5rem;">
						<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
							{localize('NIMBLE.activationEffects.healingRecipient')}
						</h5>
					</header>

					<select
						onchange={({ target }) =>
							updateEffectNode(document, effects, node, 'recipient', target.value || null)}
					>
						<option value="" selected={node.recipient !== 'self'}>
							{localize('NIMBLE.activationEffects.healingRecipients.targets')}
						</option>
						<option value="self" selected={node.recipient === 'self'}>
							{localize('NIMBLE.activationEffects.healingRecipients.self')}
						</option>
					</select>
				</label>

				<label>
					<header class="nimble-header" style="padding-inline-end: 0.5rem;">
						<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
							Target Disposition
						</h5>
					</header>

					<select
						onchange={({ target }) =>
							updateEffectNode(document, effects, node, 'targetDisposition', target.value)}
					>
						{#each dispositionOptions as { value, label }}
							<option {value} selected={value === (node.targetDisposition ?? 'any')}>
								{label}
							</option>
						{/each}
					</select>
				</label>
			</div>

			{#if node.recipient === 'self'}
				{@render SelfApplies(node)}
			{/if}
		</div>
	</div>
</li>
{#snippet SelfApplies(node)}
	<div style="width: 100%;">
		<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
			{localize('NIMBLE.activationEffects.applyEffectNode.applies')}
		</h5>
		<TagGroup
			options={selfAppliesOptions}
			selectedOptions={[node.waitsForClick ? 'click' : 'used']}
			toggleOption={(value) =>
				updateEffectNode(document, effects, node, 'waitsForClick', value === 'click')}
		/>
	</div>
{/snippet}
