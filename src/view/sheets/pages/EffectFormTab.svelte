<!--
@component
The Form tab of an effect on an item: the effect is a transformation, into the creature in the box. Its settings
are a preset, or under Advanced the same parts as the Transform window, with Always keep, Never keep and More
abilities. Its texts say "the actor". Each change saves at once.
-->
<script lang="ts">
	import type { EffectFormTabProps } from '#types/components/EffectSheet.d.ts';
	import localize from '#utils/localize.js';
	import GroupHeading from '#view/actorSheets/parts/GroupHeading.svelte';
	import SettingLine from '#view/actorSheets/parts/SettingLine.svelte';
	import FormSettingsParts from '#view/components/transformation/FormSettingsParts.svelte';
	import TransformPresets from '#view/components/transformation/TransformPresets.svelte';
	import {
		createEffectFormTabState,
		type FormTabEffect,
		type KeepList,
	} from './effectFormTabState.svelte.ts';

	let { effect: activeEffect, editable }: EffectFormTabProps = $props();

	const TEXT = 'NIMBLE.transformation';
	const TAB = `${TEXT}.formTab`;
	const tab = createEffectFormTabState(
		() => activeEffect as unknown as FormTabEffect,
		() => editable,
	);
	const uid = $props.id();

	/** The drop zone under the pointer. */
	let over = $state<'creature' | KeepList | 'more' | null>(null);
	let menuOpen = $state(false);
	let presetLine: HTMLDivElement | undefined = $state();
	let changeButton: HTMLButtonElement | undefined = $state();

	$effect(() => {
		if (!menuOpen) return;
		const closeFrom = (event: Event) => {
			if (event.target instanceof Node && presetLine?.contains(event.target)) return;
			menuOpen = false;
		};
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			changeButton?.focus();
			menuOpen = false;
		};
		document.addEventListener('pointerdown', closeFrom, true);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('pointerdown', closeFrom, true);
			document.removeEventListener('keydown', onKey);
		};
	});

	function dragOver(zone: typeof over) {
		return (event: DragEvent) => {
			event.preventDefault();
			over = zone;
		};
	}

	function choosePreset(id: string) {
		menuOpen = false;
		tab.choosePreset(id);
	}
</script>

{#snippet keptList(list: KeepList, label: string)}
	{@const items = list === 'always' ? tab.always : tab.never}
	<div class="kept-list">
		<span class="list-label">{label}</span>
		{#if items.length}
			<ul class="items" aria-label={label}>
				{#each items as item (item.identifier)}
					<li class="item">
						{#if item.img}<img src={item.img} alt="" />{/if}
						<span class="item-name">{item.name}</span>
						<button
							type="button"
							class="nimble-u-reset-button remove"
							aria-label={localize(`${TAB}.removeItem`, { name: item.name })}
							data-tooltip={localize(`${TAB}.removeItem`, { name: item.name })}
							onclick={() => tab.removeKept(list, item.identifier)}
							><i class="fa-solid fa-xmark"></i></button
						>
					</li>
				{/each}
			</ul>
		{/if}
		<div
			class="zone"
			class:over={over === list}
			role="group"
			aria-label={label}
			ondragover={dragOver(list)}
			ondragleave={() => (over = null)}
			ondrop={(event) => {
				over = null;
				void tab.dropKept(list, event);
			}}
		>
			{localize(`${TAB}.dragItems`)}
		</div>
	</div>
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
				<SettingLine
					label={localize(`${TAB}.whichCreature`)}
					hint={localize(`${TAB}.whichCreatureHint`)}
				>
					<span></span>
				</SettingLine>
				<div
					class="box"
					class:empty={!tab.creature}
					class:over={over === 'creature'}
					role="group"
					aria-label={tab.creature?.name ?? localize(`${TEXT}.dragHere`)}
					ondragover={dragOver('creature')}
					ondragleave={() => (over = null)}
					ondrop={(event) => {
						over = null;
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
			</div>

			{#if tab.advanced}
				<div class="preset-line" bind:this={presetLine}>
					<p class="preset">
						{localize(`${TEXT}.preset`)}
						<b>{tab.presetName}</b>
					</p>
					<button
						type="button"
						class="nimble-u-reset-button change"
						aria-label={localize(`${TAB}.changePreset`)}
						aria-haspopup="menu"
						aria-expanded={menuOpen}
						bind:this={changeButton}
						onclick={() => (menuOpen = !menuOpen)}
					>
						{localize(`${TAB}.change`)}<i class="fa-solid fa-chevron-down"></i>
					</button>
					{#if menuOpen}
						<div class="menu" role="menu" aria-label={localize(`${TAB}.changePreset`)}>
							{#each tab.presets.filter(({ id }) => id !== 'custom') as { id, name, checked } (id)}
								<button
									type="button"
									class="nimble-u-reset-button"
									role="menuitemradio"
									aria-checked={checked}
									onclick={() => choosePreset(id)}
								>
									{name}
								</button>
							{/each}
						</div>
					{/if}
				</div>
			{:else}
				<TransformPresets
					presets={tab.presets}
					summary={null}
					note=""
					onchoose={tab.choosePreset}
				/>
			{/if}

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
				<FormSettingsParts
					parts={tab.parts}
					controls={tab.controls}
					showResults={false}
					saveOnChange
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
							{#if tab.moreAbilities.length}
								<ul class="items" aria-label={localize(`${TAB}.moreAbilities`)}>
									{#each tab.moreAbilities as item, index (index)}
										<li class="item">
											{#if item.img}<img src={item.img} alt="" />{/if}
											<span class="item-name">{item.name}</span>
											<button
												type="button"
												class="nimble-u-reset-button remove"
												aria-label={localize(`${TAB}.removeItem`, { name: item.name })}
												data-tooltip={localize(`${TAB}.removeItem`, { name: item.name })}
												onclick={() => tab.removeMoreAbility(index)}
												><i class="fa-solid fa-xmark"></i></button
											>
										</li>
									{/each}
								</ul>
							{/if}
							<div
								class="zone"
								class:over={over === 'more'}
								role="group"
								aria-label={localize(`${TAB}.moreAbilities`)}
								ondragover={dragOver('more')}
								ondragleave={() => (over = null)}
								ondrop={(event) => {
									over = null;
									void tab.dropMoreAbility(event);
								}}
							>
								<i class="fa-solid fa-arrow-down-to-bracket"></i>{localize(`${TAB}.dragItems`)}
							</div>
						</div>
					{/snippet}
				</FormSettingsParts>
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
	.box.empty,
	.zone {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		border-style: dashed;
		font-size: 0.812rem;
		font-weight: 600;
		color: var(--nimble-ui-ink-muted);
	}
	.box.empty {
		padding-right: 5px;
	}
	.zone {
		min-height: 36px;
		padding: 4px 8px;
		border: 1px dashed var(--nimble-ui-ring);
		border-radius: 4px;
		text-align: center;
	}
	.box.over,
	.zone.over {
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
	.preset-line {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 8px;
	}
	.preset {
		margin: 0;
		font-size: 0.812rem;
	}
	.change {
		display: flex;
		align-items: center;
		gap: 6px;
		min-height: 28px;
		padding: 0 8px;
		border: 1px solid var(--nimble-ui-ring);
		border-radius: 4px;
		font-size: 0.781rem;
		font-weight: 600;
		color: var(--nimble-ui-ink);
	}
	.change:hover,
	.change[aria-expanded='true'] {
		background: var(--nimble-ui-hover);
	}
	.change i {
		font-size: 0.688rem;
		color: var(--nimble-ui-ink-dim);
	}
	.menu {
		position: absolute;
		top: 100%;
		right: 0;
		z-index: 4;
		min-width: 11rem;
		margin-top: 4px;
		padding: 4px;
		border: 1px solid var(--nimble-ui-line);
		border-radius: 4px;
		background: var(--nimble-ui-raised);
		box-shadow: 0 8px 24px rgb(0 0 0 / 28%);
	}
	.menu button {
		display: block;
		width: 100%;
		padding: 6px 8px;
		border-radius: 3px;
		font: 600 0.75rem/1.2 var(--nimble-primary-font);
		color: var(--nimble-ui-ink);
		text-align: left;
		white-space: nowrap;
	}
	.menu button:hover,
	.menu button:focus-visible {
		background: var(--nimble-ui-hover);
		outline: none;
	}
	.menu button[aria-checked='true'] {
		color: var(--nimble-ui-highlight);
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
	.items {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: 0 0 4px;
		padding: 0;
		list-style: none;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		min-height: 28px;
		font-size: 0.812rem;
		font-weight: 500;
	}
	.item img {
		flex: none;
		width: 24px;
		height: 24px;
		border: 0;
		border-radius: 3px;
		object-fit: cover;
	}
	.item-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
