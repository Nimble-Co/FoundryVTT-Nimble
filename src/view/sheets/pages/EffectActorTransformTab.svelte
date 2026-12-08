<!--
@component
The Form tab of an effect on an item: the effect is a transformation, into the creature in the box, one from a
list that the player chooses, or no creature, and Features to choose. Its settings are a preset, or under Advanced the same parts as the
Transform window, with Always keep, Never keep and More abilities. With no creature, there are no presets and
Advanced has only the keep groups and the end. Its texts say "the actor". Each change saves at once.
-->
<script lang="ts">
	import type { EffectActorTransformTabProps } from '#types/components/EffectSheet.d.ts';
	import type {
		ActorTransformCreatureChoice,
		ActorTransformFeatureSource,
	} from '../../../models/activeEffect/nimbleEffectChoices.js';
	import localize from '#utils/localize.js';
	import GroupHeading from '#view/actorSheets/parts/GroupHeading.svelte';
	import SettingLine from '#view/actorSheets/parts/SettingLine.svelte';
	import ViewSwitch from '#view/actorSheets/parts/ViewSwitch.svelte';
	import ActorTransformSettingsParts from '#view/components/actorTransformation/ActorTransformSettingsParts.svelte';
	import ActorTransformPresets from '#view/components/actorTransformation/ActorTransformPresets.svelte';
	import DroppedItemList from '#view/components/DroppedItemList.svelte';
	import ActorTransformPresetMenu from '../components/ActorTransformPresetMenu.svelte';
	import {
		createEffectActorTransformTabState,
		type ActorTransformTabEffect,
		type KeepList,
	} from './effectActorTransformTabState.svelte.ts';

	let { effect: activeEffect, editable }: EffectActorTransformTabProps = $props();

	const TEXT = 'NIMBLE.transformation';
	const TAB = `${TEXT}.formTab`;
	const tab = createEffectActorTransformTabState(
		() => activeEffect as unknown as ActorTransformTabEffect,
		() => editable,
	);
	const uid = $props.id();

	/** The creature box is under the pointer. */
	let overCreature = $state(false);
</script>

{#snippet keptList(list: KeepList, label: string)}
	{@const items = list === 'always' ? tab.always : tab.never}
	<div class="kept-list">
		<span class="list-label">{label}</span>
		<DroppedItemList
			{label}
			items={items.map(({ identifier, name, img }) => ({ key: identifier, name, img }))}
			onremove={(identifier) => tab.removeKept(list, identifier)}
			ondrop={(event) => void tab.dropKept(list, event)}
		/>
	</div>
{/snippet}

{#snippet moreAbilities()}
	<DroppedItemList
		label={localize(`${TAB}.moreAbilities`)}
		items={tab.moreAbilities.map(({ name, img }, index) => ({ key: index, name, img }))}
		zoneIcon="fa-solid fa-arrow-down-to-bracket"
		onremove={tab.removeMoreAbility}
		ondrop={(event) => void tab.dropMoreAbility(event)}
	/>
{/snippet}

<section class="nimble-sheet__body nimble-sheet__body--item form-tab">
	<fieldset class="part" disabled={!editable}>
		<SettingLine
			id="{uid}-on"
			label={localize(`${TAB}.isTransformation`)}
			hint={localize(`${TAB}.isTransformationHint`)}
		>
			<input
				id="{uid}-on"
				type="checkbox"
				role="switch"
				checked={tab.on}
				aria-describedby="{uid}-on-hint"
				onchange={(event) => tab.setOn(event.currentTarget.checked)}
			/>
		</SettingLine>

		{#if tab.on}
			<div>
				<GroupHeading label={localize(`${TAB}.creatureHeading`)} flush />
				<SettingLine label={localize(`${TAB}.whichCreature`)} hint={tab.choice.hint}>
					<ViewSwitch
						label={localize(`${TAB}.whichCreature`)}
						value={tab.choice.value}
						options={tab.choice.options}
						onchange={(next) => tab.choice.choose(next as ActorTransformCreatureChoice)}
					/>
				</SettingLine>
				{#if tab.choice.value === 'list'}
					<DroppedItemList
						label={localize(`${TAB}.creatureHeading`)}
						items={tab.choice.list.map(({ uuid, name, img, info }) => ({
							key: uuid,
							name,
							img,
							info,
						}))}
						zoneIcon="fa-solid fa-arrow-down-to-bracket"
						zoneText={localize(`${TAB}.dragCreatures`)}
						onremove={tab.choice.remove}
						ondrop={(event) => void tab.choice.dropOnList(event)}
					/>
				{:else if tab.choice.value === 'none' && tab.choice.none}
					{@const none = tab.choice.none}
					<SettingLine label={localize(`${TAB}.image`)} hint={localize(`${TAB}.imageHint`)}>
						{#if none.img}
							<button
								type="button"
								class="nimble-u-reset-button image"
								aria-label={localize(`${TAB}.chooseImage`)}
								data-tooltip={localize(`${TAB}.chooseImage`)}
								onclick={tab.choice.pickNoneImage}><img src={none.img} alt="" /></button
							>
						{:else}
							<button type="button" class="choose-image" onclick={tab.choice.pickNoneImage}
								><i class="fa-solid fa-image"></i>{localize(`${TAB}.chooseImage`)}</button
							>
						{/if}
					</SettingLine>
					<SettingLine id="{uid}-size" label={localize(`${TAB}.size`)}>
						<select
							id="{uid}-size"
							class="size"
							value={none.size}
							onchange={(event) => tab.choice.setNoneSize(event.currentTarget.value)}
						>
							{#each tab.choice.sizes as { value, label } (value)}
								<option {value}>{label}</option>
							{/each}
						</select>
					</SettingLine>
					<SettingLine label={localize(`${TAB}.abilities`)} hint={localize(`${TAB}.abilitiesHint`)}>
						<span></span>
					</SettingLine>
					{@render moreAbilities()}
				{:else}
					<div
						class="box"
						class:empty={!tab.creature}
						class:over={overCreature}
						role="group"
						aria-label={tab.creature?.name ?? localize(`${TEXT}.dragHere`)}
						ondragover={(event) => {
							event.preventDefault();
							overCreature = true;
						}}
						ondragleave={() => (overCreature = false)}
						ondrop={(event) => {
							overCreature = false;
							void tab.dropCreature(event);
						}}
					>
						{#if tab.creature}
							{#if tab.creature.img}<img class="portrait" src={tab.creature.img} alt="" />{/if}
							<span class="who">
								<b>{tab.creature.name}</b>
								{#if tab.creature.missing}
									<small class="missing">{localize(`${TAB}.creatureMissing`)}</small>
								{:else if tab.creature.info}
									<small>{tab.creature.info}</small>
								{/if}
							</span>
							<button
								type="button"
								class="nimble-u-reset-button remove"
								aria-label={localize(`${TEXT}.removeCreature`, { name: tab.creature.name })}
								data-tooltip={localize(`${TEXT}.removeCreature`, { name: tab.creature.name })}
								onclick={tab.clearCreature}><i class="fa-solid fa-xmark"></i></button
							>
						{:else}
							<i class="fa-solid fa-arrow-down-to-bracket"></i>{localize(`${TEXT}.dragHere`)}
						{/if}
					</div>
				{/if}
			</div>

			{#if tab.choice.value !== 'none'}
				{#if tab.advanced}
					<ActorTransformPresetMenu
						name={tab.presetName}
						presets={tab.presets}
						onchoose={tab.choosePreset}
					/>
				{:else}
					<ActorTransformPresets
						presets={tab.presets}
						summary={null}
						note=""
						onchoose={tab.choosePreset}
					/>
				{/if}
			{/if}

			<div>
				<GroupHeading label={localize(`${TEXT}.featuresToChoose.heading`)} flush />
				<p class="help">{tab.features.help}</p>
				<SettingLine label={localize(`${TEXT}.featuresToChoose.from`)} hint={tab.features.hint}>
					<ViewSwitch
						label={localize(`${TEXT}.featuresToChoose.from`)}
						value={tab.features.value}
						options={tab.features.options}
						onchange={(next) => tab.features.choose(next as ActorTransformFeatureSource)}
					/>
				</SettingLine>
				{#if tab.features.value === 'group'}
					<SettingLine id="{uid}-feature-group" label={localize(`${TEXT}.featuresToChoose.group`)}>
						<input
							id="{uid}-feature-group"
							class="feature-group"
							type="text"
							value={tab.features.group}
							onchange={(event) => tab.features.setGroup(event.currentTarget.value)}
						/>
					</SettingLine>
				{:else if tab.features.value === 'list'}
					<DroppedItemList
						label={localize(`${TEXT}.featuresToChoose.heading`)}
						items={tab.features.list}
						zoneIcon="fa-solid fa-arrow-down-to-bracket"
						onremove={tab.features.remove}
						ondrop={(event) => void tab.features.dropOnList(event)}
					/>
				{/if}
				{#if tab.features.value !== 'none'}
					<SettingLine
						id="{uid}-feature-count"
						label={localize(`${TEXT}.featuresToChoose.count`)}
						hint={localize(`${TEXT}.featuresToChoose.countHint`)}
					>
						<input
							id="{uid}-feature-count"
							class="feature-count"
							type="number"
							min="0"
							step="1"
							value={tab.features.count}
							aria-describedby="{uid}-feature-count-hint"
							onchange={(event) => tab.features.setCount(event.currentTarget.valueAsNumber)}
						/>
					</SettingLine>
				{/if}
			</div>

			<SettingLine
				id="{uid}-endable"
				label={localize(`${TAB}.endable`)}
				hint={localize(`${TAB}.endableHint`)}
			>
				<input
					id="{uid}-endable"
					type="checkbox"
					role="switch"
					checked={tab.endable}
					aria-describedby="{uid}-endable-hint"
					onchange={(event) => tab.setEndable(event.currentTarget.checked)}
				/>
			</SettingLine>
		{/if}
	</fieldset>

	{#if tab.on}
		<button
			type="button"
			class="nimble-u-reset-button advanced"
			aria-expanded={tab.advanced}
			onclick={tab.toggleAdvanced}
		>
			<i class="fa-solid fa-chevron-{tab.advanced ? 'down' : 'right'}"></i>
			{localize(`${TEXT}.advanced`)}
		</button>

		{#if tab.advanced && tab.parts}
			<fieldset class="part" disabled={!editable}>
				<ActorTransformSettingsParts
					parts={tab.parts}
					controls={tab.controls}
					showResults={false}
					saveOnChange
					hasCreature={tab.choice.value !== 'none'}
				>
					{#snippet afterKeep()}
						<div class="keep-lists">
							{@render keptList('always', localize(`${TAB}.alwaysKeep`))}
							{@render keptList('never', localize(`${TAB}.neverKeep`))}
						</div>
					{/snippet}
					{#snippet afterAbilities()}
						<div>
							<GroupHeading label={localize(`${TAB}.moreAbilities`)} flush />
							<p class="help">{localize(`${TAB}.moreAbilitiesHelp`)}</p>
							{@render moreAbilities()}
						</div>
					{/snippet}
				</ActorTransformSettingsParts>
				<SettingLine
					id="{uid}-keep-temp-hp"
					label={localize(`${TAB}.keepTempHpOnChange`)}
					hint={localize(`${TAB}.keepTempHpOnChangeHint`)}
				>
					<input
						id="{uid}-keep-temp-hp"
						type="checkbox"
						role="switch"
						checked={tab.keepTempHpOnChange}
						aria-describedby="{uid}-keep-temp-hp-hint"
						onchange={(event) => tab.setKeepTempHpOnChange(event.currentTarget.checked)}
					/>
				</SettingLine>
			</fieldset>
		{/if}
	{/if}
</section>

<style>
	.form-tab {
		gap: 11px;
		font-family: var(--nimble-primary-font);
		color: var(--nimble-ui-ink);
	}
	.part {
		display: flex;
		flex-direction: column;
		gap: 11px;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}
	.part :global(.line) {
		padding-inline: 0;
	}
	.box {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		min-height: 54px;
		margin-top: 4px;
		padding: 5px 0 5px 5px;
		border: 1px solid var(--nimble-ui-ring);
		border-radius: 4px;
	}
	.box.empty {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		border-style: dashed;
		font-size: 0.812rem;
		font-weight: 600;
		color: var(--nimble-ui-ink-muted);
		padding-right: 5px;
	}
	.box.over {
		border-color: var(--nimble-ui-highlight);
		background: var(--nimble-ui-hover);
	}
	.portrait {
		flex: none;
		width: 42px;
		height: 42px;
		border: 0;
		border-radius: 4px;
		object-fit: cover;
		object-position: top;
	}
	.who {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		overflow-wrap: anywhere;
	}
	.who b {
		font-size: 0.906rem;
		font-weight: 700;
		line-height: 1.2;
	}
	.who small {
		font-size: 0.781rem;
		font-weight: 500;
		line-height: 1.3;
		color: var(--nimble-ui-ink-muted);
	}
	.who .missing {
		color: var(--nimble-ui-warn);
	}
	.remove {
		flex: none;
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border-radius: 4px;
		color: var(--nimble-ui-ink-dim);
	}
	.box .remove {
		margin: 0 4px 0 -4px;
	}
	.remove:hover {
		color: var(--nimble-ui-ink);
		background: var(--nimble-ui-hover);
	}
	.image {
		width: 42px;
		height: 42px;
		border-radius: 4px;
	}
	.image img {
		width: 100%;
		height: 100%;
		border: 0;
		border-radius: 4px;
		object-fit: cover;
	}
	.feature-group {
		flex: none;
		width: 220px;
	}
	.feature-count {
		flex: none;
		width: 64px;
		text-align: center;
	}
	.size {
		flex: none;
		width: auto;
		min-width: 110px;
	}
	.choose-image {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		width: auto;
		height: 32px;
		padding: 0 10px;
		font-size: 0.812rem;
		font-weight: 600;
	}
	.advanced {
		display: flex;
		align-items: center;
		align-self: flex-start;
		gap: 8px;
		min-height: 28px;
		padding: 0 4px;
		border-radius: 4px;
		font-size: 0.781rem;
		font-weight: 700;
		color: var(--nimble-ui-ink);
	}
	.advanced:hover {
		background: var(--nimble-ui-hover);
	}
	.advanced i {
		width: 10px;
		font-size: 0.688rem;
		color: var(--nimble-ui-ink-dim);
	}
	.help {
		margin: 0 0 4px;
		font-size: 0.812rem;
		font-weight: 500;
		line-height: 1.4;
		color: var(--nimble-ui-ink);
	}
	.keep-lists {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px 12px;
		margin-top: 8px;
	}
	.kept-list {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}
	.list-label {
		font-size: 0.812rem;
		font-weight: 700;
	}
</style>
