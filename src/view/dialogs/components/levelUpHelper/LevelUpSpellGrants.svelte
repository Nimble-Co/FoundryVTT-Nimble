<script lang="ts">
	import type { LevelUpSpellGrantsProps } from '#types/components/LevelUpSpellGrants.d.ts';
	import { getSpellsFromIndex } from '#utils/spell/getSpellsFromIndex.js';
	import localize from '#utils/localize.js';
	import Hint from '../../../components/Hint.svelte';
	import SchoolSelection from '../characterCreator/SchoolSelection.svelte';
	import SpellSelection from '../characterCreator/SpellSelection.svelte';
	import LevelUpSpellCard from './LevelUpSpellCard.svelte';
	import { createLevelUpSpellGrantsState } from './LevelUpSpellGrants.svelte.ts';

	let {
		actor,
		spells,
		onlyCostOptionsOf,
		actorAfterLevelUp,
		schoolSelections,
		spellSelections,
		spellIndex,
		selectedSchools,
		selectedSpells,
		confirmedSchools,
		spellsToRemove,
		exceptionSelections,
		selectedExceptions,
		onSchoolsChange,
		onSpellsChange,
		onExceptionsChange,
		onConfirmedChange,
	}: LevelUpSpellGrantsProps = $props();

	const state = createLevelUpSpellGrantsState(() => ({
		actor,
		spells,
		schoolSelections,
		spellSelections,
		spellIndex,
		selectedSchools,
		selectedSpells,
		confirmedSchools,
		spellsToRemove,
		exceptionSelections,
		selectedExceptions,
		onSchoolsChange,
		onSpellsChange,
		onExceptionsChange,
		onConfirmedChange,
	}));
	const {
		handleSchoolSelect,
		handleSchoolConfirm,
		handleSchoolEdit,
		handleSpellSelect,
		handleExceptionSelect,
	} = state;
	const hasAnyGrants = $derived(state.hasAnyGrants);
	const spellsBySchool = $derived(state.spellsBySchool);
</script>

{#if hasAnyGrants}
	<section class="level-up-spell-grants">
		<header>
			<h3 class="nimble-heading" data-heading-variant="section">
				{localize('NIMBLE.spellGrants.levelUpHeader')}
			</h3>
		</header>

		<Hint hintText={localize('NIMBLE.spellGrants.levelUpHint')} />

		{#if spells.length > 0}
			{#each [...spellsBySchool.entries()] as [school, schoolSpells] (school)}
				<div class="level-up-spell-grants__school-group">
					<h4
						class="level-up-spell-grants__school-label nimble-heading"
						data-heading-variant="subsection"
					>
						{localize('NIMBLE.spellGrants.grantedSchoolLabel')}: ({localize(
							CONFIG.NIMBLE.spellSchools[school] ?? school,
						)})
					</h4>
					<ul class="level-up-spell-grants__spell-list">
						{#each schoolSpells as spell (spell.uuid)}
							<LevelUpSpellCard
								{spell}
								{actor}
								onlyCostOptions={onlyCostOptionsOf?.(spell.uuid) ?? []}
								{actorAfterLevelUp}
							/>
						{/each}
					</ul>
				</div>
			{/each}
		{/if}

		{#if schoolSelections.length > 0 && spellIndex}
			{#each schoolSelections as group (group.ruleId)}
				{#if confirmedSchools.has(group.ruleId)}
					{@const schools = selectedSchools.get(group.ruleId) ?? []}
					{@const schoolSpells = getSpellsFromIndex(spellIndex, schools, group.tiers, {
						utilityOnly: group.utilityOnly,
						forClass: group.forClass,
					})}
					<div class="level-up-spell-grants__confirmed-group">
						<div class="level-up-spell-grants__confirmed-header">
							<span class="level-up-spell-grants__confirmed-label">
								{localize('NIMBLE.spellGrants.selectedSchoolLabel')}: {schools
									.map((s) => localize(CONFIG.NIMBLE.spellSchools[s] ?? s))
									.join(', ')}
							</span>
							<button
								type="button"
								class="level-up-spell-grants__edit-button"
								aria-label={localize('NIMBLE.spellGrants.changeSelection')}
								onclick={() => handleSchoolEdit(group.ruleId)}
							>
								<i class="fa-solid fa-edit"></i>
							</button>
						</div>
						<ul class="level-up-spell-grants__spell-list">
							{#each schoolSpells as spell (spell.uuid)}
								<LevelUpSpellCard {spell} {actor} />
							{/each}
						</ul>
					</div>
				{:else}
					<SchoolSelection
						{group}
						{spellIndex}
						selected={selectedSchools.get(group.ruleId) ?? []}
						onSelect={(schools) => handleSchoolSelect(group.ruleId, schools)}
						isConfirmed={false}
						onConfirm={() => handleSchoolConfirm(group.ruleId)}
					/>
				{/if}
			{/each}
		{/if}

		{#if spellSelections.length > 0}
			{#each spellSelections as group (group.ruleId)}
				<SpellSelection
					{group}
					selected={selectedSpells.get(group.ruleId) ?? []}
					onSelect={(spellUuids) => handleSpellSelect(group.ruleId, spellUuids)}
				/>
			{/each}
		{/if}

		{#if exceptionSelections.length > 0}
			<div class="level-up-spell-grants__exception-group">
				<h4
					class="level-up-spell-grants__exception-label nimble-heading"
					data-heading-variant="subsection"
				>
					{localize('NIMBLE.spellGrants.levelUpExceptionHeader')}
				</h4>
				<Hint hintText={localize('NIMBLE.spellGrants.levelUpExceptionHint')} />
				{#each exceptionSelections as group (group.ruleId)}
					<SpellSelection
						{group}
						selected={selectedExceptions.get(group.ruleId) ?? []}
						onSelect={(spellUuids) => handleExceptionSelect(group.ruleId, spellUuids)}
					/>
				{/each}
			</div>
		{/if}

		{#if spellsToRemove.length > 0}
			<div class="level-up-spell-grants__removal-group">
				<h4
					class="level-up-spell-grants__removal-label nimble-heading"
					data-heading-variant="subsection"
				>
					{localize('NIMBLE.spellGrants.levelUpRemovalHeader')}
				</h4>
				<Hint hintText={localize('NIMBLE.spellGrants.levelUpRemovalHint')} />
				<ul class="level-up-spell-grants__spell-list">
					{#each spellsToRemove as spell (spell.uuid)}
						<LevelUpSpellCard
							spell={{ ...spell, school: '', tier: 0, isUtility: false, classes: [] }}
						/>
					{/each}
				</ul>
			</div>
		{/if}
	</section>
{/if}

<style lang="scss">
	.level-up-spell-grants {
		margin-top: 1rem;

		.nimble-heading {
			margin: 1rem 0 1rem 0;
		}

		&__school-group {
			margin-bottom: 1rem;

			&:last-child {
				margin-bottom: 0;
			}
		}

		&__school-label {
			margin: 0 0 0.5rem 0;
		}

		&__removal-group {
			margin-bottom: 1rem;

			&:last-child {
				margin-bottom: 0;
			}
		}

		&__removal-label {
			margin: 0 0 0.5rem 0;
		}

		&__exception-group {
			margin-bottom: 1rem;

			&:last-child {
				margin-bottom: 0;
			}
		}

		&__exception-label {
			margin: 0 0 0.5rem 0;
		}

		&__spell-list {
			display: flex;
			flex-direction: column;
			margin: 0.5rem 0 0 0;
			padding: 0;
		}

		&__confirmed-group {
			margin-top: 0.75rem;
			padding: 0.75rem;
			background: var(--nimble-box-background-color);
			border: 1px solid var(--nimble-card-border-color);
			border-radius: 4px;
		}

		&__confirmed-header {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 0.5rem;
			margin-bottom: 0.5rem;
		}

		&__confirmed-label {
			font-size: var(--nimble-sm-text);
			font-weight: 600;
			color: var(--nimble-dark-text-color);
		}

		&__edit-button {
			display: flex;
			align-items: center;
			justify-content: center;
			width: 1.75rem;
			height: 1.75rem;
			padding: 0;
			font-size: var(--nimble-sm-text);
			background: transparent;
			border: 1px solid var(--nimble-card-border-color);
			border-radius: 4px;
			cursor: pointer;
			color: var(--nimble-medium-text-color);
			transition: var(--nimble-standard-transition);

			&:hover {
				border-color: var(--nimble-accent-color);
				color: var(--nimble-dark-text-color);
			}
		}
	}
</style>
