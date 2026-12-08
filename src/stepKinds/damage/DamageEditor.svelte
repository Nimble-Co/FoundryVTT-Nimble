<script>
	import { getContext } from 'svelte';
	import { createEffectNode } from '#utils/treeManipulation/createEffectNode.js';
	import { deleteEffectNode } from '#utils/treeManipulation/deleteEffectNode.js';
	import { updateEffectNode } from '#utils/treeManipulation/updateEffectNode.js';
	import StepAddButtons from '../editor/StepAddButtons.svelte';
	import { showStepAddButtons } from '../editor/showStepAddButtons.js';
	import localize from '#utils/localize.js';
	import {
		damageTypeChoices,
		getDispositionOptions,
		getValidActionConsequences,
	} from '#view/sheets/pages/itemActivationEffectsConfigTabHelpers.js';

	let { node, parentNode = null, document, effects } = $props();

	const dispositionOptions = getDispositionOptions();

	// From context: the registry of step editors imports this component.
	const stepEditorComponent = getContext('stepEditorComponent');
</script>

{#snippet MainConfig(node, parentNode = null)}
	<div
		class="nimble-effect-main-config"
		class:nimble-effect-main-config--roll={node.type === 'damage' || node.type === 'healing'}
		class:nimble-effect-main-config--no-sub-config={parentNode &&
			node.parentContext !== 'sharedRolls'}
	>
		<div class="nimble-config-block nimble-card">
			<!-- Check the damage node id against the first damage node id in the effects list -->
			{#if node.id === effects.find((effect) => effect.type === 'damage')?.id}
				<label class="nimble-field">
					<input
						type="checkbox"
						checked={node.canMiss}
						onchange={({ target }) =>
							updateEffectNode(document, effects, node, 'canMiss', target.checked)}
					/>

					<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.activationEffects.canMiss')}
					</h5>
				</label>

				<label class="nimble-field">
					<input
						type="checkbox"
						checked={node.canCrit}
						onchange={({ target }) =>
							updateEffectNode(document, effects, node, 'canCrit', target.checked)}
					/>

					<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.activationEffects.canCrit')}
					</h5>
				</label>
			{/if}

			<!-- Only a top-level damage node can defer: damage nested under an
			outcome is already gated on that outcome being known. -->
			{#if !parentNode}
				<label class="nimble-field">
					<input
						type="checkbox"
						checked={node.deferredRoll}
						onchange={({ target }) =>
							updateEffectNode(document, effects, node, 'deferredRoll', target.checked)}
					/>

					<h5
						class="nimble-field__label nimble-heading"
						data-heading-variant="field"
						data-tooltip={localize('NIMBLE.activationEffects.deferredRollHint')}
					>
						{localize('NIMBLE.activationEffects.deferredRoll')}
					</h5>
				</label>
			{/if}

			{#if !parentNode && node.id !== effects.find((effect) => effect.type === 'damage')?.id}
				<label class="nimble-field">
					<input
						type="checkbox"
						checked={node.dividesWithDice}
						onchange={({ target }) =>
							updateEffectNode(document, effects, node, 'dividesWithDice', target.checked)}
					/>

					<h5
						class="nimble-field__label nimble-heading"
						data-heading-variant="field"
						data-tooltip={localize('NIMBLE.activationEffects.dividesWithDiceHint')}
					>
						{localize('NIMBLE.activationEffects.dividesWithDice')}
					</h5>
				</label>
			{/if}

			<label class="nimble-field">
				<input
					type="checkbox"
					checked={node.ignoreArmor}
					onchange={({ target }) =>
						updateEffectNode(document, effects, node, 'ignoreArmor', target.checked)}
				/>

				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.ignoreArmor')}
				</h5>
			</label>

			<label class="nimble-field">
				<input
					type="checkbox"
					checked={node.ignoreAllies}
					onchange={({ target }) =>
						updateEffectNode(document, effects, node, 'ignoreAllies', target.checked)}
				/>

				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.onlyDamageHostile')}
				</h5>
			</label>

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
                        onclick={() => openScalingDialog(document, node)}
                    >
                        <i
                            class="nimble-button__icon fa-solid fa-arrow-up-right-dots"
                        ></i>
                    </button> -->

				<label>
					<header class="nimble-header" style="padding-inline-end: 0.5rem;">
						<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
							{localize('NIMBLE.activationEffects.damageType')}
						</h5>
					</header>

					<select
						onchange={({ target }) =>
							updateEffectNode(document, effects, node, 'damageType', target.value)}
					>
						{#each damageTypeChoices() as { value, label }}
							<option {value} selected={value === (node.damageType ?? '')}>{label}</option>
						{/each}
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
		</div>
	</div>
{/snippet}

<li class="nimble-effect-tree__item" data-node-id={node.id}>
	{#if !parentNode || node.parentContext === 'sharedRolls'}
		<details open>
			<summary class="nimble-tree-node-summary">
				<h4 class="nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.damage')}
				</h4>

				<button
					class="nimble-button nimble-effect-tree__button"
					data-button-variant="icon"
					aria-label={localize('NIMBLE.activationEffects.deleteDamage')}
					data-tooltip={localize('NIMBLE.activationEffects.deleteDamage')}
					type="button"
					onclick={() => deleteEffectNode(document, effects, node.id)}
				>
					<i class="fa-solid fa-trash"></i>
				</button>
			</summary>

			{@render MainConfig(node, parentNode)}

			<ul class="nimble-effect-tree__list">
				{#each getValidActionConsequences(node) as [key, label]}
					<li class="nimble-effect-tree__item">
						<header>
							<h4 class="nimble-heading" data-heading-variant="field">
								{label}
							</h4>

							{#if node.parentContext === 'sharedRolls'}
								<button
									class="nimble-button nimble-effect-tree__button"
									data-button-variant="icon"
									aria-label={localize('NIMBLE.activationEffects.addSharedRoll')}
									data-tooltip={localize('NIMBLE.activationEffects.addSharedRoll')}
									type="button"
									onclick={(event) =>
										createEffectNode(document, effects, 'damageOutcome', event, key)}
								>
									<i class="fa-solid fa-square-plus"></i>
								</button>
							{:else}
								<button
									class="nimble-button nimble-effect-tree__button"
									data-button-variant="icon"
									aria-label={localize('NIMBLE.activationEffects.addChild')}
									data-tooltip={localize('NIMBLE.activationEffects.addChild')}
									type="button"
									onclick={showStepAddButtons}
								>
									<i class="fa-solid fa-square-plus"></i>
								</button>
							{/if}
						</header>

						<StepAddButtons {node} context={key} {document} {effects} />

						{#if node?.on?.[key]?.length}
							<ul class="nimble-effect-tree__list">
								{#each node.on[key] as childNode}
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
				{/each}
			</ul>
		</details>
	{:else}
		<header>
			<h4 class="nimble-heading" data-heading-variant="field">
				{localize('NIMBLE.activationEffects.damage')}
			</h4>

			<button
				class="nimble-button nimble-effect-tree__button"
				data-button-variant="icon"
				aria-label={localize('NIMBLE.activationEffects.deleteDamage')}
				data-tooltip={localize('NIMBLE.activationEffects.deleteDamage')}
				type="button"
				onclick={() => deleteEffectNode(document, effects, node.id)}
			>
				<i class="fa-solid fa-trash"></i>
			</button>
		</header>

		{@render MainConfig(node, parentNode)}
	{/if}
</li>
