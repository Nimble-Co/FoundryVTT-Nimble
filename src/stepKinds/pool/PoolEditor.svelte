<script lang="ts">
	import type { StepEditorProps } from '#types/components/StepEditor.d.ts';
	import type { PoolNode } from '#types/effectTree.js';
	import { deleteEffectNode } from '#utils/treeManipulation/deleteEffectNode.js';
	import { updateEffectNode } from '#utils/treeManipulation/updateEffectNode.js';
	import TagGroup from '#view/components/TagGroup.svelte';
	import localize from '#utils/localize.js';
	import {
		POOL_PREDICATE_PLACEHOLDER,
		getPoolActions,
		getPoolTypes,
	} from '#view/sheets/pages/itemActivationEffectsConfigTabHelpers.js';

	let { node, document, effects }: StepEditorProps<PoolNode> = $props();

	const poolTypes = getPoolTypes();
	const poolActions = getPoolActions();
</script>

<li class="nimble-effect-tree__item" data-node-id={node.id}>
	<header>
		<h4 class="nimble-heading" data-heading-variant="field">
			{localize('NIMBLE.activationEffects.pool')}
		</h4>

		<button
			class="nimble-button nimble-effect-tree__button"
			data-button-variant="icon"
			aria-label={localize('NIMBLE.activationEffects.poolNode.config.deleteLabel')}
			data-tooltip={localize('NIMBLE.activationEffects.poolNode.config.deleteLabel')}
			type="button"
			onclick={() => deleteEffectNode(document, effects, node.id)}
		>
			<i class="fa-solid fa-trash"></i>
		</button>
	</header>

	<div
		class="nimble-effect-main-config nimble-effect-main-config--no-sub-config"
		style="--nimble-card-width: 320px;"
	>
		<div class="nimble-config-block nimble-card">
			<div style="width: 100%;">
				<header class="nimble-header">
					<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.activationEffects.poolNode.config.poolTypeLabel')}
					</h5>
				</header>
				<TagGroup
					options={poolTypes}
					selectedOptions={[node.poolType]}
					toggleOption={(value) => updateEffectNode(document, effects, node, 'poolType', value)}
				/>
			</div>

			<div style="width: 100%;">
				<header class="nimble-header">
					<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.activationEffects.poolNode.config.actionLabel')}
					</h5>
				</header>
				<TagGroup
					options={poolActions}
					selectedOptions={[node.action]}
					toggleOption={(value) => updateEffectNode(document, effects, node, 'action', value)}
				/>
			</div>

			<label class="nimble-field" style="width: 100%;">
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.poolNode.config.identifierLabel')}
				</h5>
				<input
					type="text"
					value={node.poolIdentifier}
					onchange={({ currentTarget }) =>
						updateEffectNode(document, effects, node, 'poolIdentifier', currentTarget.value)}
				/>
			</label>

			<label class="nimble-field" style="width: 100%;">
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.poolNode.config.valueLabel')}
				</h5>
				<input
					type="number"
					min="0"
					step="1"
					value={node.value}
					onchange={({ currentTarget }) =>
						updateEffectNode(document, effects, node, 'value', Number(currentTarget.value) || 0)}
				/>
			</label>

			<label class="nimble-field" style="width: 100%;">
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.poolNode.config.predicateLabel')}
				</h5>
				<textarea
					rows="2"
					placeholder={POOL_PREDICATE_PLACEHOLDER}
					value={JSON.stringify(node.predicate ?? {})}
					onchange={({ currentTarget }) => {
						try {
							const parsed = currentTarget.value.trim() ? JSON.parse(currentTarget.value) : {};
							updateEffectNode(document, effects, node, 'predicate', parsed);
						} catch (_err) {
							ui.notifications?.error(
								localize('NIMBLE.activationEffects.poolNode.config.predicateInvalid'),
							);
							currentTarget.value = JSON.stringify(node.predicate ?? {});
						}
					}}
				></textarea>
			</label>

			{#if node.action === 'rollDie' || node.action === 'rollPool'}
				<label
					class="nimble-field"
					style="width: 100%; flex-direction: row; align-items: center; gap: 0.5rem;"
				>
					<input
						type="checkbox"
						checked={node.suppressChat === true}
						onchange={({ currentTarget }) =>
							updateEffectNode(document, effects, node, 'suppressChat', currentTarget.checked)}
					/>
					<span
						class="nimble-field__label nimble-heading nimble-effect-tree__hint"
						data-heading-variant="field"
						data-tooltip={localize('NIMBLE.activationEffects.poolNode.config.suppressChatHint')}
					>
						{localize('NIMBLE.activationEffects.poolNode.config.suppressChatLabel')}
					</span>
				</label>
			{/if}
		</div>
	</div>
</li>
