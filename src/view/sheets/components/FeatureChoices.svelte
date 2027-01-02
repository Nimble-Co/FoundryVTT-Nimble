<script lang="ts">
	import type { FeatureSheetProps } from '#types/components/FeatureSheet.d.ts';
	import localize from '#utils/localize.js';
	import DocumentPicker from '#view/components/DocumentPicker.svelte';
	import { createFeatureChoices } from './FeatureChoicesState.svelte.ts';

	let { item }: Pick<FeatureSheetProps, 'item'> = $props();
	const editor = createFeatureChoices(() => item);
	const text = (key: string) => localize(`NIMBLE.featureSheet.choices.${key}`);
</script>

{#if editor.supported}
	<div class="choices">
		<header class="nimble-section-header">
			<h3 class="nimble-heading">{text('title')}</h3>
		</header>
		{#if editor.editing}
			{#if editor.kind}
				<p>{text(editor.kind === 'friends' ? 'friendsHint' : 'companionHint')}</p>
			{/if}
			{#if editor.addSummon}<p>{text('newSummon')}</p>{/if}
			{#each editor.rows as row, index (row.option.id)}
				{@const option = row.option}
				{@const config = option.companion}
				<details open={row.open}>
					<summary>
						{#if config?.image}<img alt="" src={config.image} />{/if}
						{option.label || text(config ? 'newCompanion' : 'newFriends')}
					</summary>
					<div class="fields">
						<label>{text('label')}<input type="text" bind:value={option.label} /></label>
						<label
							>{text('levels')}<input
								type="text"
								bind:value={row.levels}
								placeholder={text('allLevels')}
							/></label
						>
						{#if config}
							<label
								>{text('creatureLabel')}<input
									type="text"
									bind:value={config.creatureLabel}
									placeholder={localize('NIMBLE.levelUpDialog.animal')}
								/></label
							>
							<label
								>{text('creatures')}<input
									type="text"
									bind:value={row.creatures}
									placeholder={text('examples')}
								/></label
							>
							<div class="image">
								<label>{text('image')}<input type="text" bind:value={config.image} /></label>
								<button type="button" class="nimble-button" onclick={() => editor.browse(option)}
									>{text('browse')}</button
								>
							</div>
							<strong>{text('included')}</strong>
							{#each editor.grants(option) as rule (rule.id)}
								<DocumentPicker
									value={String(rule.uuid)}
									documentTypes={['Item.feature']}
									onChange={(uuid) => {
										if (uuid) rule.uuid = uuid;
										else option.rules = option.rules.filter((entry) => entry !== rule);
									}}
								/>
							{/each}
							<DocumentPicker
								value=""
								documentTypes={['Item.feature']}
								placeholder={text('dropFeature')}
								onChange={(uuid) => editor.addGrant(option, uuid)}
							/>
							<strong>{text('optional')}</strong>
							<p>{text('tradeHint')}</p>
							{#each config.abilities as uuid, i (i)}
								<DocumentPicker
									value={uuid}
									documentTypes={['Item.feature']}
									onChange={(value) => {
										if (value) config.abilities[i] = value;
										else config.abilities.splice(i, 1);
									}}
								/>
							{/each}
							<DocumentPicker
								value=""
								documentTypes={['Item.feature']}
								placeholder={text('dropOptional')}
								onChange={(uuid) => {
									if (uuid) config.abilities.push(uuid);
								}}
							/>
							{#if config.abilities.length}
								<label>{text('tradeGroup')}<input type="text" bind:value={config.group} /></label>
								<label
									>{text('tradeCount')}<input
										type="number"
										min="1"
										step="1"
										bind:value={config.count}
									/></label
								>
							{/if}
						{:else}
							<label>{text('groups')}<input type="text" bind:value={row.groups} /></label>
							<label
								>{text('count')}<input
									type="number"
									min="1"
									step="1"
									bind:value={option.selectionCount}
								/></label
							>
						{/if}
						<button type="button" class="nimble-button" onclick={() => editor.rows.splice(index, 1)}
							>{text('remove')}</button
						>
					</div>
				</details>
			{/each}
		{:else if editor.stored.length}
			<p>{editor.stored.map((option) => option.label).join(' · ')}</p>
			<button class="nimble-button" type="button" onclick={editor.edit}>{text('edit')}</button>
		{/if}
		{#if editor.editing || !editor.stored.length}
			<div class="actions">
				{#if editor.kind !== 'companion'}<button
						type="button"
						class="nimble-button"
						onclick={() => editor.add('friends')}>{text('addFriends')}</button
					>{/if}
				{#if editor.kind !== 'friends'}<button
						type="button"
						class="nimble-button"
						onclick={() => editor.add('companion')}>{text('addCompanion')}</button
					>{/if}
			</div>
		{/if}
		{#if editor.editing}
			{#if editor.error}<p role="alert">{editor.error}</p>{/if}
			<div class="actions">
				<button class="nimble-button" type="button" disabled={editor.saving} onclick={editor.cancel}
					>{localize('NIMBLE.ui.cancel')}</button
				>
				<button class="nimble-button" type="button" disabled={editor.saving} onclick={editor.save}
					>{text('save')}</button
				>
			</div>
		{/if}
	</div>
{/if}

<style lang="scss">
	.choices,
	.fields {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.5rem;
	}
	p {
		margin: 0;
		color: var(--nimble-ui-ink-muted);
		line-height: 1.35;
	}
	p[role='alert'] {
		color: var(--color-level-error);
	}
	details {
		border: 1px solid var(--nimble-ui-ring);
		border-radius: 5px;
		background: var(--nimble-box-background-color);
	}
	summary {
		cursor: pointer;
		font-weight: 600;
		padding: 0.55rem 0.75rem;
	}
	img {
		width: 1.5rem;
		height: 1.5rem;
		object-fit: cover;
		vertical-align: middle;
		border-radius: 3px;
	}
	.fields {
		padding: 0 0.75rem 0.75rem;
	}
	label {
		display: grid;
		gap: 0.2rem;
		min-width: 0;
	}
	.image,
	.actions {
		display: flex;
		gap: 0.45rem;
		align-items: end;
	}
	.image label,
	.actions button {
		flex: 1;
	}
	.image button {
		width: auto;
	}
	strong {
		margin-top: 0.4rem;
	}
</style>
