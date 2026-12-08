<script>
	import { deleteEffectNode } from '#utils/treeManipulation/deleteEffectNode.js';
	import { updateEffectNode } from '#utils/treeManipulation/updateEffectNode.js';
	import TagGroup from '#view/components/TagGroup.svelte';
	import localize from '#utils/localize.js';
	import {
		getMoveDirections,
		getMoveKinds,
		getMoveRecipients,
		moveStepFields,
	} from '#view/sheets/pages/itemActivationEffectsConfigTabHelpers.js';

	let { node, document, effects } = $props();

	const moveKinds = getMoveKinds();
	const moveDirections = getMoveDirections();
	const sizeCategories = Object.entries(CONFIG.NIMBLE.sizeCategories);
</script>

<li class="nimble-effect-tree__item" data-node-id={node.id}>
	<header>
		<h4 class="nimble-heading" data-heading-variant="field">
			{localize('NIMBLE.activationEffects.move')}
		</h4>

		<button
			class="nimble-button nimble-effect-tree__button"
			data-button-variant="icon"
			aria-label={localize('NIMBLE.activationEffects.deleteMove')}
			data-tooltip={localize('NIMBLE.activationEffects.deleteMove')}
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
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.moveNode.kind')}
				</h5>
				<TagGroup
					options={moveKinds}
					selectedOptions={[node.kind]}
					toggleOption={(value) => updateEffectNode(document, effects, node, 'kind', value)}
				/>
			</div>

			<div style="width: 100%;">
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.moveNode.recipient')}
				</h5>
				<TagGroup
					options={getMoveRecipients(node.parentContext)}
					selectedOptions={[node.recipient]}
					toggleOption={(value) => updateEffectNode(document, effects, node, 'recipient', value)}
				/>
			</div>

			<label class="nimble-field" data-field-variant="stacked">
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.moveNode.distance')}
				</h5>
				<input
					type="text"
					value={node.distance}
					placeholder="@speed"
					onchange={({ target }) =>
						updateEffectNode(document, effects, node, 'distance', target.value)}
				/>
				<small class="nimble-hint"
					>{localize('NIMBLE.activationEffects.moveNode.distanceHint')}</small
				>
			</label>

			<details style="width: 100%;">
				<summary class="nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.moveNode.distanceBySize')}
				</summary>
				{#each sizeCategories as [size, sizeLabel]}
					<label class="nimble-field">
						<span class="nimble-field__label nimble-effect-tree__hint">{sizeLabel}</span>
						<input
							type="text"
							value={node.distanceBySize?.[size] ?? ''}
							onchange={({ target }) =>
								updateEffectNode(document, effects, node, `distanceBySize.${size}`, target.value)}
						/>
					</label>
				{/each}
			</details>

			{#if moveStepFields(node).ignoreDifficultTerrain}
				<label class="nimble-field">
					<input
						type="checkbox"
						checked={node.ignoreDifficultTerrain}
						onchange={({ target }) =>
							updateEffectNode(document, effects, node, 'ignoreDifficultTerrain', target.checked)}
					/>
					<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.activationEffects.moveNode.ignoreDifficultTerrain')}
					</h5>
				</label>
			{/if}

			<label class="nimble-field">
				<input
					type="checkbox"
					checked={moveStepFields(node).upTo}
					onchange={({ target }) =>
						updateEffectNode(document, effects, node, 'upTo', target.checked)}
				/>
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.moveNode.upTo')}
				</h5>
			</label>

			{#if moveStepFields(node).sightOnly}
				<label class="nimble-field">
					<input
						type="checkbox"
						checked={node.sightOnly ?? false}
						onchange={({ target }) =>
							updateEffectNode(document, effects, node, 'sightOnly', target.checked)}
					/>
					<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.activationEffects.moveNode.sightOnly')}
					</h5>
				</label>
				<small class="nimble-hint">
					{localize('NIMBLE.activationEffects.moveNode.sightOnlyHint')}
				</small>
			{/if}

			<label class="nimble-field" data-field-variant="stacked">
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.moveNode.cardText')}
				</h5>
				<input
					type="text"
					value={node.cardText ?? ''}
					onchange={({ target }) =>
						updateEffectNode(document, effects, node, 'cardText', target.value)}
				/>
				<small class="nimble-hint">
					{localize('NIMBLE.activationEffects.moveNode.cardTextHint')}
				</small>
			</label>

			{#if node.recipient !== 'self'}
				<div style="width: 100%;">
					<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.activationEffects.moveNode.direction')}
					</h5>
					<TagGroup
						options={moveDirections}
						selectedOptions={[node.direction]}
						toggleOption={(value) => updateEffectNode(document, effects, node, 'direction', value)}
					/>
				</div>
			{/if}
		</div>
	</div>
</li>
