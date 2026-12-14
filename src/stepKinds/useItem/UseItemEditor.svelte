<script lang="ts">
	import type { StepEditorProps } from '#types/components/StepEditor.d.ts';
	import type { UseItemFreeOf, UseItemNode } from '#types/effectTree.js';
	import { deleteEffectNode } from '#utils/treeManipulation/deleteEffectNode.js';
	import { updateEffectNode } from '#utils/treeManipulation/updateEffectNode.js';
	import { itemsAfterDrop } from '#utils/documents/itemsAfterDrop.js';
	import TagGroup from '#view/components/TagGroup.svelte';
	import DroppedItemList from '#view/components/DroppedItemList.svelte';
	import localize from '#utils/localize.js';
	import {
		getUseItemFreeOf,
		getUseItemWhen,
		toggleInList,
	} from '#view/sheets/pages/itemActivationEffectsConfigTabHelpers.js';

	let { node, document, effects }: StepEditorProps<UseItemNode> = $props();

	const useItemWhen = getUseItemWhen();
	const useItemFreeOf = getUseItemFreeOf();
</script>

<li class="nimble-effect-tree__item" data-node-id={node.id}>
	<header>
		<h4 class="nimble-heading" data-heading-variant="field">
			{localize('NIMBLE.activationEffects.useItem')}
		</h4>

		<button
			class="nimble-button nimble-effect-tree__button"
			data-button-variant="icon"
			aria-label={localize('NIMBLE.activationEffects.useItemNode.delete')}
			data-tooltip={localize('NIMBLE.activationEffects.useItemNode.delete')}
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
					{localize('NIMBLE.activationEffects.useItemNode.items')}
				</h5>
				<DroppedItemList
					label={localize('NIMBLE.activationEffects.useItemNode.items')}
					items={node.items.map(({ identifier, name, img }) => ({ key: identifier, name, img }))}
					zoneIcon="fa-solid fa-arrow-down-to-bracket"
					zoneText={localize('NIMBLE.activationEffects.useItemNode.dragItems')}
					onremove={(identifier) =>
						updateEffectNode(
							document,
							effects,
							node,
							'items',
							node.items.filter((item) => item.identifier !== identifier),
						)}
					ondrop={async (event) => {
						const items = await itemsAfterDrop(node.items, event);
						if (items) await updateEffectNode(document, effects, node, 'items', items);
					}}
				/>
			</div>

			<div style="width: 100%;">
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.useItemNode.when.label')}
				</h5>
				<TagGroup
					options={useItemWhen}
					selectedOptions={[node.when]}
					toggleOption={(value) => updateEffectNode(document, effects, node, 'when', value)}
				/>
			</div>

			<div style="width: 100%;">
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.useItemNode.freeOf.label')}
				</h5>
				<TagGroup
					options={useItemFreeOf}
					selectedOptions={node.freeOf}
					toggleOption={(value) =>
						updateEffectNode(
							document,
							effects,
							node,
							'freeOf',
							toggleInList(node.freeOf, value as UseItemFreeOf),
						)}
				/>
			</div>

			<label class="nimble-field">
				<input
					type="checkbox"
					checked={node.noTempHp}
					onchange={({ currentTarget }) =>
						updateEffectNode(document, effects, node, 'noTempHp', currentTarget.checked)}
				/>
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.useItemNode.noTempHp')}
				</h5>
			</label>

			<label class="nimble-field">
				<input
					type="checkbox"
					checked={node.notCurrentForm ?? false}
					onchange={({ currentTarget }) =>
						updateEffectNode(document, effects, node, 'notCurrentForm', currentTarget.checked)}
				/>
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.useItemNode.notCurrentForm')}
				</h5>
			</label>

			<label class="nimble-field">
				<input
					type="checkbox"
					checked={node.copyIfNotOwned ?? false}
					onchange={({ currentTarget }) =>
						updateEffectNode(document, effects, node, 'copyIfNotOwned', currentTarget.checked)}
				/>
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.useItemNode.copyIfNotOwned')}
				</h5>
			</label>

			<label class="nimble-field" data-field-variant="stacked">
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.useItemNode.text')}
				</h5>
				<input
					type="text"
					value={node.text}
					onchange={({ currentTarget }) =>
						updateEffectNode(document, effects, node, 'text', currentTarget.value)}
				/>
				<small class="nimble-hint">
					{localize('NIMBLE.activationEffects.useItemNode.textHint')}
				</small>
			</label>
		</div>
	</div>
</li>
