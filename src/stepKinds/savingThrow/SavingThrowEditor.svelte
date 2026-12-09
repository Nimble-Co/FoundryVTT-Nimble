<script lang="ts">
	import type { StepEditorProps } from '#types/components/StepEditor.d.ts';
	import type { StepComponent } from '#types/stepKind.d.ts';
	import type { SavingThrowNode } from '#types/effectTree.js';
	import { getContext } from 'svelte';
	import { createEffectNode } from '#utils/treeManipulation/createEffectNode.js';
	import { deleteEffectNode } from '#utils/treeManipulation/deleteEffectNode.js';
	import { updateEffectNode } from '#utils/treeManipulation/updateEffectNode.js';
	import TagGroup from '#view/components/TagGroup.svelte';
	import StepAddButtons from '../editor/StepAddButtons.svelte';
	import { showStepAddButtons } from '../editor/showStepAddButtons.js';
	import localize from '#utils/localize.js';
	import {
		getSaveRollModes,
		prepareSavingThrowOptions,
	} from '#view/sheets/pages/itemActivationEffectsConfigTabHelpers.js';

	let { node, document, effects }: StepEditorProps<SavingThrowNode> = $props();
	const { saves } = CONFIG.NIMBLE;

	const saveRollModes = getSaveRollModes();
	const savingThrowOptions = prepareSavingThrowOptions(CONFIG.NIMBLE.savingThrows);

	// From context: the registry of step editors imports this component.
	const stepEditorComponent =
		getContext<(type: unknown) => StepComponent | null>('stepEditorComponent');
</script>

<li class="nimble-effect-tree__item" data-node-id={node.id}>
	<details open>
		<summary class="nimble-tree-node-summary">
			<h4 class="nimble-heading" data-heading-variant="field">{saves.save}</h4>

			<button
				class="nimble-button nimble-effect-tree__button"
				data-button-variant="icon"
				aria-label={saves.deleteSavePrompt}
				data-tooltip={saves.deleteSavePrompt}
				type="button"
				onclick={() => deleteEffectNode(document, effects, node.id)}
			>
				<i class="fa-solid fa-trash"></i>
			</button>
		</summary>

		<div class="nimble-effect-main-config">
			<div class="nimble-config-block nimble-card">
				<div style="width: 100%; flex-grow: 1;">
					<header class="nimble-header">
						<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
							{saves.saveType}
						</h5>
					</header>

					<TagGroup
						options={savingThrowOptions}
						selectedOptions={[node.saveType ?? node.savingThrowType]}
						toggleOption={(value) => updateEffectNode(document, effects, node, 'saveType', value)}
					/>
				</div>

				<label>
					<header class="nimble-header">
						<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
							{localize('NIMBLE.activationEffects.customSaveDC')}
						</h5>
					</header>

					<input
						type="text"
						value={node.saveDC ?? ''}
						onchange={({ currentTarget }) =>
							updateEffectNode(document, effects, node, 'saveDC', currentTarget.value)}
					/>
					<small class="nimble-hint">{localize('NIMBLE.activationEffects.customSaveDCHint')}</small>
				</label>

				<div style="width: 100%;">
					<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.activationEffects.saveRollMode')}
					</h5>
					<TagGroup
						options={saveRollModes}
						selectedOptions={[node.rollMode ?? 0]}
						toggleOption={(value) => updateEffectNode(document, effects, node, 'rollMode', value)}
					/>
				</div>

				<label class="nimble-field">
					<input
						type="checkbox"
						checked={node.repeat ?? false}
						onchange={({ currentTarget }) =>
							updateEffectNode(document, effects, node, 'repeat', currentTarget.checked)}
					/>
					<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.activationEffects.repeatSave')}
					</h5>
				</label>

				{#if node.repeat}
					<small class="nimble-hint">{localize('NIMBLE.activationEffects.repeatSaveHint')}</small>

					<label style="width: 100%;">
						<header class="nimble-header">
							<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
								{localize('NIMBLE.activationEffects.stopButton')}
							</h5>
						</header>

						<input
							type="text"
							value={node.stopText ?? ''}
							placeholder={localize('NIMBLE.chat.saveRepeats.stop')}
							onchange={({ currentTarget }) =>
								updateEffectNode(document, effects, node, 'stopText', currentTarget.value)}
						/>
					</label>
				{/if}
			</div>
		</div>

		<ul class="nimble-effect-tree__list">
			<li class="nimble-effect-tree__item">
				<header>
					<h4 class="nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.activationEffects.sharedRolls')}
					</h4>

					<button
						class="nimble-button nimble-effect-tree__button"
						data-button-variant="icon"
						aria-label={localize('NIMBLE.activationEffects.addSharedRoll')}
						data-tooltip={localize('NIMBLE.activationEffects.addSharedRoll')}
						type="button"
						onclick={(event) => createEffectNode(document, effects, 'damage', event, 'sharedRolls')}
					>
						<i class="fa-solid fa-square-plus"></i>
					</button>
				</header>

				{#if node?.sharedRolls?.length}
					<ul class="nimble-effect-tree__list">
						{#each node.sharedRolls as childNode}
							{@const ChildEditor = stepEditorComponent(childNode?.type)}
							{#if ChildEditor}<ChildEditor
									node={childNode}
									parentNode={node}
									{document}
									{effects}
								/>{/if}
						{/each}
					</ul>
				{:else}
					<span class="nimble-effect-tree__hint">{localize('NIMBLE.activationEffects.none')}</span>
				{/if}
			</li>

			<li class="nimble-effect-tree__item">
				<header>
					<h4 class="nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.activationEffects.onFailedSave')}
					</h4>

					<button
						class="nimble-button nimble-effect-tree__button"
						data-button-variant="icon"
						aria-label={localize('NIMBLE.activationEffects.addOnFail')}
						data-tooltip={localize('NIMBLE.activationEffects.addOnFail')}
						type="button"
						onclick={showStepAddButtons}
					>
						<i class="fa-solid fa-square-plus"></i>
					</button>
				</header>

				<StepAddButtons {node} context={'failedSave'} {document} {effects} />

				{#if node?.on?.failedSave?.length}
					<ul class="nimble-effect-tree__list">
						{#each node.on.failedSave as childNode}
							{@const ChildEditor = stepEditorComponent(childNode?.type)}
							{#if ChildEditor}<ChildEditor
									node={childNode}
									parentNode={node}
									{document}
									{effects}
								/>{/if}
						{/each}
					</ul>
				{:else}
					<span class="nimble-effect-tree__hint"
						>{localize('NIMBLE.activationEffects.noAdditionalEffects')}</span
					>
				{/if}
			</li>

			<li class="nimble-effect-tree__item">
				<header>
					<h4 class="nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.activationEffects.onPassedSave')}
					</h4>

					<button
						class="nimble-button nimble-effect-tree__button"
						data-button-variant="icon"
						aria-label={localize('NIMBLE.activationEffects.addOnSave')}
						data-tooltip={localize('NIMBLE.activationEffects.addOnSave')}
						type="button"
						onclick={showStepAddButtons}
					>
						<i class="fa-solid fa-square-plus"></i>
					</button>
				</header>

				<StepAddButtons {node} context={'passedSave'} {document} {effects} />

				{#if node?.on?.passedSave?.length}
					<ul class="nimble-effect-tree__list">
						{#each node.on.passedSave as childNode}
							{@const ChildEditor = stepEditorComponent(childNode?.type)}
							{#if ChildEditor}<ChildEditor
									node={childNode}
									parentNode={node}
									{document}
									{effects}
								/>{/if}
						{/each}
					</ul>
				{:else}
					<span class="nimble-effect-tree__hint"
						>{localize('NIMBLE.activationEffects.noAdditionalEffects')}</span
					>
				{/if}
			</li>
		</ul>
	</details>
</li>
