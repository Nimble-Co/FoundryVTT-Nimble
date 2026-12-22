<script lang="ts">
	import type { ApplyEffectNodeConfigProps } from '#types/components/ApplyEffectNodeConfig.d.ts';
	import localize from '#utils/localize.ts';
	import { updateEffectNode } from '#utils/treeManipulation/updateEffectNode.ts';
	import ItemEffectSelect from '../../components/ItemEffectSelect.svelte';
	import TagGroup from '../../components/TagGroup.svelte';
	import { getSelfAppliesOptions } from '../pages/itemActivationEffectsConfigTabHelpers.ts';
	import { moveOptions, tempHealingOptions } from './applyEffectNodeOptions.ts';

	const WORDS = 'NIMBLE.activationEffects.applyEffectNode';

	let { node, document, effects }: ApplyEffectNodeConfigProps = $props();

	const SAVE_BRANCH_WORDS: Record<string, string> = {
		failedSave: 'saversFail',
		passedSave: 'saversPass',
	};
	const saversWord = $derived(SAVE_BRANCH_WORDS[node.parentContext ?? '']);
	const recipients = $derived([
		{ value: 'targets', label: localize(`${WORDS}.recipients.targets`) },
		{ value: 'self', label: localize(`${WORDS}.recipients.self`) },
		{ value: 'heroes', label: localize(`${WORDS}.recipients.heroes`) },
		...(saversWord
			? [{ value: 'savers', label: localize(`${WORDS}.recipients.${saversWord}`) }]
			: []),
	]);
	const conditionName = $derived(
		node.condition ? (CONFIG.NIMBLE.conditions[node.condition] ?? node.condition) : null,
	);
	const tempHealing = $derived(tempHealingOptions(effects));
	const moves = $derived(moveOptions(effects));
	const appliesOptions = getSelfAppliesOptions();

	function storeEffect(effectId: string | null) {
		return updateEffectNode(document, effects, node, 'effectId', effectId);
	}
</script>

{#if conditionName && !node.effectId}
	<p class="nimble-apply-effect-config__condition">
		{localize(`${WORDS}.condition`, { name: conditionName })}
	</p>
{:else}
	<div class="nimble-field" data-field-variant="stacked">
		<h5
			class="nimble-field__label nimble-heading"
			data-heading-variant="field"
			id={`${node.id}-effect-label`}
		>
			{localize(`${WORDS}.effect`)}
		</h5>
		<ItemEffectSelect
			item={document as never}
			value={node.effectId}
			onchange={storeEffect}
			recipient={node.recipient === 'self' ? 'self' : 'targets'}
			labelledby={`${node.id}-effect-label`}
		/>
	</div>
{/if}

<div style="width: 100%;">
	<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
		{localize(`${WORDS}.recipient`)}
	</h5>
	<TagGroup
		options={recipients}
		selectedOptions={[node.recipient]}
		toggleOption={(value) => updateEffectNode(document, effects, node, 'recipient', value)}
	/>
</div>

{#if node.recipient === 'self' || node.recipient === 'heroes'}
	<div style="width: 100%;">
		<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
			{localize(`${WORDS}.applies`)}
		</h5>
		<TagGroup
			options={appliesOptions}
			selectedOptions={[node.waitsForClick ? 'click' : 'used']}
			toggleOption={(value) =>
				updateEffectNode(document, effects, node, 'waitsForClick', value === 'click')}
		/>
	</div>
{/if}

{#if tempHealing.length}
	<label class="nimble-field" data-field-variant="stacked">
		<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
			{localize(`${WORDS}.tempHealing`)}
		</h5>
		<select
			onchange={({ currentTarget }) =>
				updateEffectNode(document, effects, node, 'tempHealingNodeId', currentTarget.value || null)}
		>
			<option value="" selected={!node.tempHealingNodeId}>
				{localize(`${WORDS}.noTempHealing`)}
			</option>
			{#each tempHealing as option (option.id)}
				<option value={option.id} selected={option.id === node.tempHealingNodeId}>
					{localize(`${WORDS}.tempHealingFormula`, { formula: option.formula })}
				</option>
			{/each}
		</select>
	</label>
{/if}

{#if moves.length}
	<label class="nimble-field" data-field-variant="stacked">
		<h5 class="nimble-field__label nimble-heading" data-heading-variant="field">
			{localize(`${WORDS}.move`)}
		</h5>
		<select
			aria-label={localize(`${WORDS}.move`)}
			onchange={({ currentTarget }) =>
				updateEffectNode(document, effects, node, 'moveNodeId', currentTarget.value || null)}
		>
			<option value="" selected={!node.moveNodeId}>
				{localize(`${WORDS}.noMove`)}
			</option>
			{#each moves as option (option.id)}
				<option value={option.id} selected={option.id === node.moveNodeId}>
					{localize(`${WORDS}.moveOption`, {
						kind: localize(`NIMBLE.activationEffects.moveNode.kinds.${option.kind}`),
						distance: option.distance,
					})}
				</option>
			{/each}
		</select>
		<small class="nimble-hint">{localize(`${WORDS}.moveHint`)}</small>
	</label>
{/if}

<style lang="scss">
	.nimble-apply-effect-config {
		&__condition {
			margin: 0;
		}
	}
</style>
