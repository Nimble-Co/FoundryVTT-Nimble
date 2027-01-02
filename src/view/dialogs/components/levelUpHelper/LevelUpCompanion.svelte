<script lang="ts">
	import { tick } from 'svelte';
	import type { LevelUpCompanionProps } from '#types/components/ClassFeatureSelection.d.ts';
	import localize from '#utils/localize.ts';
	import { createCompanionState } from './LevelUpCompanion.svelte.ts';

	const props: LevelUpCompanionProps = $props();
	const picker = createCompanionState(() => props);
	const option = $derived(props.option);
	const extras = $derived(option.abilities.filter((ability) => ability.extra));
	const trades = $derived(picker.items.length > 0 && extras.length > 0);
	let typing = $state(false);
	let customInput = $state<HTMLInputElement>();
	const custom = $derived(
		typing ||
			!option.config.creatures.length ||
			(!!picker.selection.creature && !option.config.creatures.includes(picker.selection.creature)),
	);

	async function chooseAnimal(select: HTMLSelectElement) {
		typing = select.selectedIndex === option.config.creatures.length + 1;
		picker.update({ creature: typing ? '' : select.value });
		if (typing) {
			await tick();
			customInput?.focus();
		}
	}
</script>

{#snippet level(value: number | undefined)}
	{#if value && value !== Number.MAX_SAFE_INTEGER}
		<small>{localize('NIMBLE.skillsConfig.levelLabel', { level: String(value) })}</small>
	{/if}
{/snippet}

<div class="companion">
	<h3><span>1</span>{localize('NIMBLE.levelUpDialog.yourCompanion')}</h3>
	<button
		type="button"
		class="size"
		aria-pressed="true"
		aria-label={localize('NIMBLE.classFeatureSelection.deselectFeatureAriaLabel', {
			featureName: option.choice.label,
		})}
		onclick={() => {
			picker.update({ creature: '', swaps: new Map() });
			props.onSelect(option.choice.id);
		}}
	>
		<img alt="" src={option.config.image || option.abilities[0].img || 'icons/svg/item-bag.svg'} />
		{option.choice.label}
		<i class="fa-solid fa-circle-check" aria-hidden="true"></i>
	</button>

	<div class="profile">
		<div class="animal">
			<label
				>{option.config.creatureLabel || localize('NIMBLE.levelUpDialog.animal')}
				{#if custom}
					<input
						type="text"
						bind:this={customInput}
						value={picker.selection.creature}
						placeholder={localize(
							option.config.creatureLabel
								? 'NIMBLE.levelUpDialog.customKind'
								: 'NIMBLE.levelUpDialog.customAnimal',
						)}
						oninput={(e) => picker.update({ creature: e.currentTarget.value })}
					/>
				{:else}
					<select value={picker.selection.creature} onchange={(e) => chooseAnimal(e.currentTarget)}>
						<option disabled value=""
							>{localize(
								option.config.creatureLabel
									? 'NIMBLE.levelUpDialog.kindHint'
									: 'NIMBLE.levelUpDialog.animalHint',
							)}</option
						>
						{#each option.config.creatures as animal}
							<option value={animal}>{animal}</option>
						{/each}
						<option>{localize('NIMBLE.levelUpDialog.otherAnimal')}</option>
					</select>
				{/if}
			</label>
			{#if custom && option.config.creatures.length}
				<button
					type="button"
					onclick={() => {
						typing = false;
						picker.update({ creature: '' });
					}}
				>
					{localize(
						option.config.creatureLabel
							? 'NIMBLE.levelUpDialog.kindList'
							: 'NIMBLE.levelUpDialog.animalList',
					)}
				</button>
			{/if}
		</div>
		<label
			>{localize('NIMBLE.levelUpDialog.companionName')}
			<input
				type="text"
				value={picker.selection.name}
				oninput={(e) => picker.update({ name: e.currentTarget.value })}
			/>
		</label>
	</div>

	<h3><span>2</span>{localize('NIMBLE.levelUpDialog.abilities')}</h3>
	{#if trades}
		<p class="advice">
			{option.config.count === 2 && extras.length === 2
				? localize('NIMBLE.levelUpDialog.companionChoices', {
						group: picker.group,
						first: extras[0].name,
						second: extras[1].name,
					})
				: localize('NIMBLE.levelUpDialog.companionTrades', { group: picker.group })}
		</p>
		<section>
			<h4>{picker.group}{@render level(picker.commonLevel)}</h4>
			{#each picker.items as item (item.id)}
				<div class="ability">
					<details>
						<summary>
							{#if item.img}<img alt="" src={item.img} />{/if}
							{item.name}
							{#if !picker.commonLevel}{@render level(item.level)}{/if}
						</summary>
						{#await item.content then content}
							<div class="rules">{@html content}</div>
						{:catch}
							<p role="alert">{localize('NIMBLE.optionSwap.grantFailed')}</p>
						{/await}
					</details>
				</div>
			{/each}
		</section>
	{/if}

	<section>
		<h4>{localize('NIMBLE.levelUpDialog.companionAbilities')}{@render level(props.levelingTo)}</h4>
		{#each option.abilities as ability (ability.uuid)}
			{@const current = picker.replacements.get(ability.uuid) ?? ''}
			{@const owned = props.ownedItemUuids.has(ability.uuid)}
			<div class="ability">
				<details>
					<summary>
						{#if ability.img}<img alt="" src={ability.img} />{/if}
						{ability.name}
						{#if !ability.extra || owned}
							<span class="tag included">{localize('NIMBLE.levelUpDialog.includedAbility')}</span>
						{:else if current}
							<span class="tag selected">{localize('NIMBLE.levelUpDialog.selectedAbility')}</span>
						{:else}
							<span class="tag">{localize('NIMBLE.levelUpDialog.optionalAbility')}</span>
						{/if}
					</summary>
					<div class="rules">{@html ability.description}</div>
				</details>
				{#if ability.extra && trades && !owned}
					<label class="replace"
						>{localize('NIMBLE.levelUpDialog.replaces')}
						<select
							aria-label={localize('NIMBLE.levelUpDialog.replacesLabel', { name: ability.name })}
							value={current}
							onchange={(e) => picker.replace(ability.uuid, e.currentTarget.value)}
						>
							<option value="">{localize('NIMBLE.levelUpDialog.noReplacement')}</option>
							{#each picker.items as item (item.id)}
								<option
									value={item.id}
									disabled={item.id !== current && picker.selection.swaps.has(item.id)}
								>
									{item.level === Number.MAX_SAFE_INTEGER || picker.commonLevel
										? item.name
										: localize('NIMBLE.levelUpDialog.earlierPick', {
												level: String(item.level),
												name: item.name,
											})}
								</option>
							{/each}
						</select>
					</label>
				{/if}
			</div>
		{/each}
	</section>
</div>

<style lang="scss">
	.companion {
		--line: 1px solid var(--nimble-card-border-color);
		--highlight: color-mix(
			in srgb,
			var(--nimble-accent-color) 12%,
			var(--nimble-box-background-color)
		);
		container-type: inline-size;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.625rem;
		font-size: 0.9375rem;
	}

	h3,
	h4,
	.size,
	summary,
	.animal,
	.replace {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	h3,
	h4 {
		font: inherit;
		font-weight: 650;
		margin: 0;
		border: none;
	}

	h3 {
		font-size: 1rem;
		span {
			display: grid;
			place-items: center;
			width: 1.375rem;
			height: 1.375rem;
			background: var(--highlight);
			color: var(--nimble-choice-card-selected-text-color);
			border-radius: 50%;
			font-size: 0.8125rem;
		}
	}

	img {
		width: 1.8rem;
		height: 1.8rem;
		flex: none;
		border: none;
		border-radius: 4px;
		object-fit: cover;
	}

	.size {
		width: 100%;
		height: auto;
		justify-content: flex-start;
		padding: 0.4375rem 0.5625rem;
		background: var(--highlight);
		border: 1px solid var(--nimble-accent-color);
		font-weight: 650;
		text-align: left;
		img {
			width: 2.25rem;
			height: 2.25rem;
		}
		i {
			margin-inline-start: auto;
			color: var(--nimble-choice-card-selected-text-color);
			font-size: 1.125rem;
		}
	}

	.profile {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem;
		padding-bottom: 0.75rem;
		border-bottom: var(--line);
		label {
			display: grid;
			min-width: 0;
			gap: 0.25rem;
			flex: 1;
		}
		input,
		select {
			width: 100%;
			min-width: 0;
		}
	}
	.animal {
		align-items: flex-end;
		button {
			width: auto;
			font-size: 0.875rem;
		}
	}

	.advice {
		margin: 0;
		line-height: 1.35;
		color: var(--nimble-medium-text-color);
	}
	section {
		border: var(--line);
		border-radius: 5px;
		background: var(--nimble-box-background-color);
		overflow: hidden;
	}
	h4 {
		justify-content: space-between;
		background: var(--highlight);
		padding: 0.5rem 0.6875rem;
	}
	small,
	.replace {
		color: var(--nimble-medium-text-color);
		font-size: 0.875rem;
		font-weight: 400;
	}
	.ability {
		position: relative;
		border-top: var(--line);
	}
	summary {
		list-style: none;
		min-height: 3rem;
		padding: 0.5rem 0.625rem;
		font-weight: 650;
		cursor: pointer;
		overflow-wrap: anywhere;
		&::-webkit-details-marker {
			display: none;
		}
		&::before {
			content: '';
			width: 0.45rem;
			height: 0.45rem;
			flex: none;
			border: solid currentColor;
			border-width: 0 1.5px 1.5px 0;
			transform: rotate(-45deg);
			margin-inline: 0.125rem 0.3125rem;
		}
		&:hover {
			color: var(--nimble-choice-card-selected-text-color);
		}
	}
	details[open] summary::before {
		transform: rotate(45deg);
	}
	.rules {
		margin: 0 0.75rem 0.75rem 4.25rem;
		line-height: 1.4;
		:global(p) {
			margin: 0.25rem 0;
		}
	}
	.tag {
		flex: none;
		border: 1px solid var(--nimble-card-border-color);
		border-radius: 4px;
		color: var(--nimble-medium-text-color);
		font-weight: 500;
		font-size: 0.8125rem;
		line-height: 1.35;
		padding: 0.0625rem 0.375rem;
		&.included {
			color: var(--nimble-roll-success-color);
		}
		&.selected {
			color: var(--nimble-choice-card-selected-text-color);
		}
		&.included,
		&.selected {
			font-weight: 650;
			background: color-mix(in srgb, currentColor 10%, transparent);
			border-color: color-mix(in srgb, currentColor 40%, transparent);
		}
	}
	.ability:has(.replace) summary {
		padding-inline-end: 13rem;
	}
	.replace {
		position: absolute;
		top: 0.5rem;
		right: 0.625rem;
		select {
			width: 7.5rem;
			min-width: 0;
		}
	}

	@container (max-width: 31rem) {
		.profile {
			grid-template-columns: minmax(0, 1fr);
		}
		.ability:has(.replace) summary {
			padding-inline-end: 0.5rem;
		}
		.replace {
			position: static;
			margin: 0 0.625rem 0.5rem 2rem;
			select {
				flex: 1;
			}
		}
		.rules {
			margin-inline-start: 0.75rem;
		}
	}
</style>
