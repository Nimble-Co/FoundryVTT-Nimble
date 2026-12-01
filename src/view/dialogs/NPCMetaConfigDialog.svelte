<script lang="ts">
	import localize from '../../utils/localize.js';
	import TagGroup from '../components/TagGroup.svelte';
	import MovementSpeed from '../sheets/components/MovementSpeed.svelte';
	import DamageDefensesConfig from './components/DamageDefensesConfig.svelte';

	function prepareSizeCategoryOptions() {
		return Object.entries(sizeCategories).map(([key, value]) => ({
			label: value,
			value: key,
		}));
	}

	function prepareMonsterTypeOptions() {
		return [
			{ label: localize('TYPES.Actor.npc'), value: 'npc' },
			{ label: localize('TYPES.Actor.minion'), value: 'minion' },
			{ label: localize('TYPES.Actor.soloMonster'), value: 'soloMonster' },
		];
	}

	async function handleMonsterTypeChange(newValue: string) {
		if (newValue === actor.type) return;

		const confirmKey = 'NIMBLE.npcConfig.confirmMonsterTypeChange';
		const confirmed = await foundry.applications.api.DialogV2.confirm({
			window: { title: localize(`${confirmKey}.title`) },
			content: `<p>${localize(`${confirmKey}.message`, {
				current: localize(`TYPES.Actor.${actor.type}`),
				target: localize(`TYPES.Actor.${newValue}`),
			})}</p>`,
			rejectClose: false,
		});

		if (confirmed !== true) return;

		await actor.convertMonsterType(newValue);
	}

	const { sizeCategories } = CONFIG.NIMBLE;

	let { actor } = $props();
</script>

<section class="nimble-sheet__body nimble-sheet__body--item">
	<label class="nimble-field" data-field-variant="stacked">
		<h3 class="nimble-heading" data-heading-variant="field">
			{localize('NIMBLE.npcConfig.level')}
		</h3>

		<input
			type="text"
			value={actor.reactive.system.details.level}
			onchange={({ target }) => actor.update({ 'system.details.level': target.value })}
		/>
	</label>

	<label class="nimble-field" data-field-variant="stacked">
		<h3 class="nimble-heading" data-heading-variant="field">
			{localize('NIMBLE.npcConfig.creatureType')}
		</h3>

		<input
			type="text"
			value={actor.reactive.system.details.creatureType}
			onchange={({ target }) => actor.update({ 'system.details.creatureType': target.value })}
		/>
	</label>

	<div class="nimble-field" data-field-variant="stacked">
		<h3 class="nimble-heading" data-heading-variant="field">
			{localize('NIMBLE.npcConfig.sizeCategory')}
		</h3>

		<TagGroup
			options={prepareSizeCategoryOptions()}
			selectedOptions={[actor.reactive._source.system.attributes.sizeCategory]}
			toggleOption={(newValue) => actor.update({ 'system.attributes.sizeCategory': newValue })}
		/>
	</div>

	<div class="nimble-field" data-field-variant="stacked">
		<h3 class="nimble-heading" data-heading-variant="field">
			{localize('NIMBLE.npcConfig.monsterType')}
		</h3>

		<TagGroup
			options={prepareMonsterTypeOptions()}
			selectedOptions={[actor.reactive.type]}
			toggleOption={handleMonsterTypeChange}
		/>
	</div>

	<DamageDefensesConfig {actor} />

	{#if actor.reactive.type === 'npc'}
		<label class="nimble-field">
			<input
				type="checkbox"
				checked={actor.reactive.system.details.isFlunky}
				onchange={({ target }) => actor.update({ 'system.details.isFlunky': target.checked })}
			/>

			<h3 class="nimble-heading" data-heading-variant="field">
				{localize('NIMBLE.npcConfig.flunky')}
			</h3>
		</label>
	{/if}

	<MovementSpeed {actor} showDefaultSpeed editingEnabled />
</section>

<style>
	.nimble-sheet__body {
		--nimble-sheet-body-padding-block-start: 0.5rem;
	}
</style>
