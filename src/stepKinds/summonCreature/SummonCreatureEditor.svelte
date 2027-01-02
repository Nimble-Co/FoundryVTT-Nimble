<script lang="ts">
	import type { StepEditorProps } from '#types/components/StepEditor.d.ts';
	import type { SummonCreatureNode } from '#types/effectTree.js';
	import { deleteEffectNode } from '#utils/treeManipulation/deleteEffectNode.js';
	import { updateEffectNode } from '#utils/treeManipulation/updateEffectNode.js';
	import localize from '#utils/localize.js';

	let { node, document, effects }: StepEditorProps<SummonCreatureNode> = $props();
</script>

<li class="nimble-effect-tree__item" data-node-id={node.id}>
	<header>
		<h4 class="nimble-heading" data-heading-variant="field">
			{localize('NIMBLE.activationEffects.summonCreature')}
		</h4>

		<button
			class="nimble-button nimble-effect-tree__button"
			data-button-variant="icon"
			aria-label={localize('NIMBLE.activationEffects.summonCreatureNode.delete')}
			data-tooltip={localize('NIMBLE.activationEffects.summonCreatureNode.delete')}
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
			<label class="nimble-field" data-field-variant="stacked">
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.summonCreatureNode.summonIdentifier')}
				</h5>
				<input
					type="text"
					value={node.summonIdentifier}
					onchange={({ currentTarget }) =>
						updateEffectNode(document, effects, node, 'summonIdentifier', currentTarget.value)}
				/>
				<small class="nimble-hint"
					>{localize('NIMBLE.activationEffects.summonCreatureNode.summonIdentifierHint')}</small
				>
			</label>

			<label class="nimble-field" data-field-variant="stacked">
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.summonCreatureNode.count')}
				</h5>
				<input
					type="text"
					value={node.count}
					placeholder="1"
					onchange={({ currentTarget }) =>
						updateEffectNode(document, effects, node, 'count', currentTarget.value)}
				/>
				<small class="nimble-hint"
					>{localize('NIMBLE.activationEffects.summonCreatureNode.countHint')}</small
				>
			</label>

			<label class="nimble-field" data-field-variant="stacked">
				<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
					{localize('NIMBLE.activationEffects.summonCreatureNode.text')}
				</h5>
				<input
					type="text"
					value={node.text}
					onchange={({ currentTarget }) =>
						updateEffectNode(document, effects, node, 'text', currentTarget.value)}
				/>
			</label>
		</div>
	</div>
</li>
