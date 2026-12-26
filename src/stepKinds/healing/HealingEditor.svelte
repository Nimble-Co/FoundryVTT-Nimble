<script lang="ts">
	import type { StepEditorProps } from '#types/components/StepEditor.d.ts';
	import type { HealingNode } from '#types/effectTree.js';
	import { deleteEffectNode } from '#utils/treeManipulation/deleteEffectNode.js';
	import { updateEffectNode } from '#utils/treeManipulation/updateEffectNode.js';
	import TagGroup from '#view/components/TagGroup.svelte';
	import localize from '#utils/localize.js';
	import {
		getDispositionOptions,
		getSelfAppliesOptions,
	} from '#view/sheets/pages/itemActivationEffectsConfigTabHelpers.js';

	let { node, document, effects }: StepEditorProps<HealingNode> = $props();
	const { healingTypes } = CONFIG.NIMBLE;

	const dispositionOptions = getDispositionOptions();
	const selfAppliesOptions = getSelfAppliesOptions();

	const setsHp = $derived(node.healingType === 'setHp');

	function changeHealingType(value: string) {
		// A Set HP step goes to the user, so the recipient is stored with it.
		if (value === 'setHp') node.recipient = 'self';
		else if (node.healingType === 'setHp') delete node.recipient;
		updateEffectNode(document, effects, node, 'healingType', value);
	}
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
						onchange={({ currentTarget }) =>
							updateEffectNode(document, effects, node, 'formula', currentTarget.value)}
					/>
				</label>

				<label>
					<header class="nimble-header" style="padding-inline-end: 0.5rem;">
						<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
							{localize('NIMBLE.activationEffects.healingType')}
						</h5>
					</header>

					<select onchange={({ currentTarget }) => changeHealingType(currentTarget.value)}>
						{#each Object.entries(healingTypes) as [value, label]}
							<option {value} selected={value === node.healingType}>{label}</option>
						{/each}
					</select>
				</label>

				{#if !setsHp}
					<label>
						<header class="nimble-header" style="padding-inline-end: 0.5rem;">
							<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
								{localize('NIMBLE.activationEffects.healingRecipient')}
							</h5>
						</header>

						<select
							onchange={({ currentTarget }) =>
								updateEffectNode(document, effects, node, 'recipient', currentTarget.value || null)}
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
							onchange={({ currentTarget }) =>
								updateEffectNode(document, effects, node, 'targetDisposition', currentTarget.value)}
						>
							{#each dispositionOptions as { value, label }}
								<option {value} selected={value === (node.targetDisposition ?? 'any')}>
									{label}
								</option>
							{/each}
						</select>
					</label>
				{/if}
			</div>

			{#if setsHp}
				<small class="nimble-hint">{localize('NIMBLE.activationEffects.setHpHint')}</small>
			{/if}

			{#if setsHp || node.recipient === 'self'}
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
