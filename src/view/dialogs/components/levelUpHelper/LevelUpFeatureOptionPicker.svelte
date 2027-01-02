<script lang="ts">
	import type {
		CompanionSelection,
		LevelUpFeatureOptionPickerProps,
	} from '#types/components/ClassFeatureSelection.d.ts';

	import FeatureCard from '../characterCreator/FeatureCard.svelte';
	import FeatureGroupSelection from '../characterCreator/FeatureGroupSelection.svelte';
	import localize from '#utils/localize.js';
	import { createFeatureOptionPickerState } from './LevelUpFeatureOptionPicker.svelte.ts';

	let {
		feature,
		companion,
		classIdentifier,
		levelingTo,
		selectedOptionId,
		selectedSubItemUuids,
		ownedItemUuids,
		classFeatureIndex,
		featureGroupReplacements,
		pickedElsewhere,
		onSelect,
		onSubItemSelect,
	}: LevelUpFeatureOptionPickerProps = $props();

	const picker = createFeatureOptionPickerState({
		feature: () => feature,
		classIdentifier: () => classIdentifier,
		levelingTo: () => levelingTo,
		selectedOptionId: () => selectedOptionId,
		selectedSubItemUuids: () => selectedSubItemUuids,
		ownedItemUuids: () => ownedItemUuids,
		classFeatureIndex: () => classFeatureIndex,
		featureGroupReplacements: () => featureGroupReplacements ?? new Map(),
		pickedElsewhere: () => pickedElsewhere ?? new Set(),
		onSelect: (optionId) => onSelect(optionId),
		onSubItemSelect: (uuid) => onSubItemSelect(uuid),
	});

	const selection: CompanionSelection = $derived(
		companion?.get(feature.uuid ?? '') ?? { name: '', creature: '', swaps: new Map() },
	);
	function update(patch: Partial<CompanionSelection>) {
		if (feature.uuid) companion?.update(feature.uuid, { ...selection, ...patch });
	}
	function replacePick(id: string, uuid: string) {
		const swaps = new Map(selection.swaps);
		if (uuid) swaps.set(id, uuid);
		else swaps.delete(id);
		update({ swaps });
	}
	const options = $derived(picker.options);
	const isSingleOption = $derived(picker.isSingleOption);
	const selectedOption = $derived(picker.selectedOption);
	const subSelectionCount = $derived(picker.subSelectionCount);
	const hasSubSelection = $derived(picker.hasSubSelection);
	const loadedSubItems = $derived(picker.loadedSubItems);
	const subItemsLoading = $derived(picker.subItemsLoading);
	const selectedSubItems = $derived(picker.selectedSubItems);
	const isExhausted = $derived(picker.isExhausted);
	const replacementSource = $derived(picker.replacementSource);
</script>

<div class="feature-option-picker">
	<ul class="feature-option-picker__parent">
		<FeatureCard {feature} asHeader />
	</ul>

	<div class="feature-option-picker__body">
		{#if picker.previews}
			<span class="feature-option-picker__hint"
				>{localize('NIMBLE.classFeatureSelection.chooseOne')}</span
			>
			{#await picker.previews}
				<p class="nimble-hint">{localize('NIMBLE.levelUpDialog.loadingFeatures')}</p>
			{:then rows}
				{@const selected = rows.find((row) => row.choice.id === selectedOptionId)}
				<ul class="feature-option-picker__list">
					{#each rows as row (row.choice.id)}
						<FeatureCard
							feature={row.abilities[0].grant}
							label={row.choice.label}
							image={row.config.image}
							isSelected={selected === row}
							onSelect={() => {
								update({ creature: '', swaps: new Map() });
								onSelect(row.choice.id);
							}}
						>
							{#snippet details()}
								{#each row.abilities as ability (ability.uuid)}
									<div class="grant">
										{#if ability.img}<img alt="" src={ability.img} />{/if}
										<div>
											<strong>{ability.name}</strong>
											{#if ability.extra}<small
													>{localize('NIMBLE.levelUpDialog.optionalAbility')}</small
												>{/if}
											<div>{@html ability.description}</div>
										</div>
									</div>
								{/each}
							{/snippet}
						</FeatureCard>
					{/each}
				</ul>
				{#if selected && companion}
					{@const picks = companion.picks(selected.config)}
					{@const animals = 'animals-' + feature.uuid}
					<strong
						>{localize('NIMBLE.levelUpDialog.companionGranted', {
							abilities: selected.abilities
								.filter((a) => !a.extra)
								.map((a) => a.name)
								.join(', '),
						})}</strong
					>
					<div class="profile">
						<label
							>{localize('NIMBLE.levelUpDialog.animal')}
							<input
								type="text"
								list={animals}
								placeholder={localize('NIMBLE.levelUpDialog.animalHint')}
								value={selection.creature}
								oninput={(e) => update({ creature: e.currentTarget.value })}
							/>
						</label>
						<datalist id={animals}>
							{#each selected.config.creatures as animal (animal)}
								<option value={animal}></option>
							{/each}
						</datalist>
						<label
							>{localize('NIMBLE.levelUpDialog.companionName')}
							<input
								type="text"
								value={selection.name}
								oninput={(e) => update({ name: e.currentTarget.value })}
							/>
						</label>
					</div>
					{#if picks.items.length && selected.config.abilities.length}
						<p class="advice">
							{localize('NIMBLE.levelUpDialog.companionChoices', { group: picks.group })}
						</p>
						{#each picks.items as pick (pick.id)}
							{@const current = selection.swaps.get(pick.id) ?? ''}
							<label class="exchange">
								<span
									>{pick.level === Number.MAX_SAFE_INTEGER
										? pick.name
										: localize('NIMBLE.levelUpDialog.earlierPick', {
												level: String(pick.level),
												name: pick.name,
											})}</span
								>
								<select
									value={current}
									onchange={(event) => replacePick(pick.id, event.currentTarget.value)}
								>
									<option value=""
										>{localize('NIMBLE.levelUpDialog.keepAbility', { name: pick.name })}</option
									>
									{#each selected.abilities.filter((a) => a.extra) as ability (ability.uuid)}
										<option
											value={ability.uuid}
											disabled={ownedItemUuids.has(ability.uuid) ||
												(ability.uuid !== current &&
													[...selection.swaps.values()].includes(ability.uuid))}
											>{localize('NIMBLE.levelUpDialog.takeInstead', {
												name: ability.name,
											})}</option
										>
									{/each}
								</select>
							</label>
						{/each}
					{/if}
				{/if}
			{:catch}
				<p role="alert">{localize('NIMBLE.optionSwap.grantFailed')}</p>
			{/await}
		{:else if isSingleOption}
			<span class="feature-option-picker__hint">{options[0].label}</span>
		{:else}
			<span class="feature-option-picker__hint">
				{localize('NIMBLE.classFeatureSelection.chooseOne')}
			</span>
			<ul class="feature-option-picker__list">
				{#each options as option (option.id)}
					{@const isSelected = selectedOptionId === option.id}
					<li class="option-item" class:selected={isSelected}>
						<button
							class="option-item__button"
							type="button"
							aria-pressed={isSelected}
							aria-label={isSelected
								? localize('NIMBLE.levelUpDialog.deselectOption')
								: localize('NIMBLE.levelUpDialog.selectOption')}
							onclick={() => onSelect(option.id)}
						>
							<span class="option-item__indicator">
								{#if isSelected}
									<i class="fa-solid fa-circle-check"></i>
								{:else}
									<i class="fa-regular fa-circle"></i>
								{/if}
							</span>
							<span class="option-item__label">{option.label}</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}

		{#if hasSubSelection && selectedOptionId}
			{#if subItemsLoading}
				<p class="nimble-hint sub-items-loading">
					{localize('NIMBLE.levelUpDialog.loadingFeatures')}
				</p>
			{:else if isExhausted}
				<p class="nimble-hint sub-items-loading">
					{replacementSource
						? localize('NIMBLE.levelUpDialog.nothingLeftSee', { feature: replacementSource })
						: localize('NIMBLE.levelUpDialog.nothingLeft')}
				</p>
			{:else if loadedSubItems.length > 0}
				<FeatureGroupSelection
					featureLabel={companion?.abilityLabel}
					groupName={selectedOption?.selectionGroups?.join('-') ?? 'selection'}
					group={{ features: loadedSubItems, selectionCount: subSelectionCount }}
					selectedFeatures={selectedSubItems}
					hideGroupName
					hiddenUuids={pickedElsewhere}
					onSelect={(item) => onSubItemSelect(item.uuid)}
				/>
			{/if}
		{/if}
	</div>
</div>

<style lang="scss">
	.feature-option-picker {
		margin-top: 1rem;
		border: 1px solid var(--nimble-card-border-color);
		border-radius: 6px;
		padding: 0.5rem 0.75rem;
		background: color-mix(in srgb, var(--nimble-box-background-color) 50%, transparent);

		// Parent renders as a bare header row, divided from the choices below.
		&__parent {
			margin: 0;
			padding: 0;
			list-style: none;
			border-bottom: 1px solid var(--nimble-card-border-color);
			padding-bottom: 0.5rem;
		}

		&__body {
			// Choices align flush with the header and the box's right edge (even gutters).
			margin-top: 0.5rem;
			display: flex;
			flex-direction: column;
			gap: 0.5rem;
		}

		// The nested group already sits under the body's spacing, so trim its own top gap
		// (the shared component ships a larger margin meant for stacked groups elsewhere).
		:global(.feature-group) {
			margin-top: 0.25rem;
		}

		// Give the "Choose one" hint and the "0 of 1 selected" count a little breathing room
		// from the box gutters.
		:global(.feature-group__hint),
		:global(.feature-group__progress) {
			padding-inline: 0.5rem;
		}

		&__hint {
			font-size: 0.875rem;
			font-weight: normal;
			color: var(--nimble-medium-text-color);
		}

		&__list {
			display: flex;
			flex-direction: column;
			gap: 0.375rem;
			margin: 0;
			padding: 0;
		}
	}

	.grant {
		display: flex;
		align-items: flex-start;
		gap: 0.625rem;
		padding-top: 0.6rem;
		font-size: 0.875rem;
		line-height: 1.4;
		img {
			width: 1.75rem;
			height: 1.75rem;
			border-radius: 4px;
			border: 0;
		}
		strong {
			font-size: 0.95rem;
		}
		small {
			margin-inline-start: 0.5rem;
			color: var(--nimble-medium-text-color);
		}
		:global(hr) {
			display: none;
		}
		:global(p) {
			margin: 0.15rem 0;
		}
	}
	.profile,
	.exchange {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
		align-items: center;
		gap: 0.75rem;
		font-size: 0.9375rem;
	}
	.profile input,
	.exchange select {
		width: 100%;
		min-width: 0;
	}
	.profile input {
		margin-top: 0.25rem;
	}
	.advice {
		border-top: 1px solid var(--nimble-card-border-color);
		padding-top: 0.625rem;
		font-size: 0.9375rem;
		line-height: 1.4;
		margin: 0.25rem 0 0;
	}
	.sub-items-loading {
		margin: 0;
	}

	.option-item {
		list-style: none;

		&__button {
			display: flex;
			align-items: center;
			gap: 0.75rem;
			width: 100%;
			padding: 0.5rem 0.75rem;
			background: var(--nimble-box-background-color);
			border: 1px solid var(--nimble-card-border-color);
			border-radius: 4px;
			cursor: pointer;
			text-align: left;
			transition: all 0.2s ease;

			&:hover {
				border-color: var(--nimble-accent-color);
			}
		}

		&.selected .option-item__button {
			border-color: var(--nimble-accent-color);
			background: color-mix(
				in srgb,
				var(--nimble-accent-color) 10%,
				var(--nimble-box-background-color)
			);
		}

		&__indicator {
			font-size: 1rem;
			color: var(--nimble-accent-color);
			flex-shrink: 0;
			width: 1rem;
			text-align: center;
		}

		&__label {
			font-size: 0.9rem;
			line-height: 1.3;
		}
	}
</style>
