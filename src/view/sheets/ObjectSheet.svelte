<script>
	import { setContext, untrack } from 'svelte';
	import localize from '../../utils/localize.js';
	import { userItemName } from '../../utils/documents/userItemName.js';
	import updateDocumentImage from '../handlers/updateDocumentImage.js';

	import IdentifierField from './components/IdentifierField.svelte';
	import ItemActivationConfigTab from './pages/ItemActivationConfigTab.svelte';
	import ItemHeader from './components/ItemHeader.svelte';
	import ItemMacroTab from './pages/ItemMacroTab.svelte';
	import ItemEffectsTab from './pages/ItemEffectsTab.svelte';
	import ItemRulesTab from './pages/ItemRulesTab.svelte';
	import ItemTabs from './components/ItemTabs.svelte';
	import WindowHead from '#view/actorSheets/parts/WindowHead.svelte';
	import ObjectContainerConfig from './components/ObjectContainerConfig.svelte';
	import ObjectDescriptionTab from './pages/ObjectDescriptionTab.svelte';
	import RangeConfig from './components/RangeConfig.svelte';
	import ReachConfig from './components/ReachConfig.svelte';
	import TagGroup from '../components/TagGroup.svelte';

	function getObjectTypeOptions() {
		return Object.entries(objectTypes).map(([key, objectType]) => ({
			label: objectType,
			value: key,
		}));
	}

	function getObjectSizeTypeOptions() {
		return Object.entries(objectSizeTypes).map(([key, objectSizeType]) => ({
			label: objectSizeType,
			value: key,
		}));
	}

	function getWeaponPropertyOptions() {
		return Object.entries(weaponProperties).map(([key, weaponProperty]) => ({
			label: weaponProperty,
			value: key,
		}));
	}

	function getArmorTypeOptions() {
		return CONFIG.NIMBLE.bodyArmorTypes.map((key) => ({
			label: localize(CONFIG.NIMBLE.armorTypes[key]),
			value: key,
		}));
	}

	/** A second click on the picked type clears it. */
	function updateArmorType(newSelection) {
		item.update({
			'system.armorType': item.reactive.system.armorType === newSelection ? '' : newSelection,
		});
	}

	function updateObjectType(newSelection) {
		item.update({
			'system.objectType': newSelection,
		});
	}

	/** A blank field means it costs the same stowed as it does in use. */
	function updateStowedSlotsRequired(value) {
		item.update({
			'system.stowedSlotsRequired': value === '' ? null : Number(value),
		});
	}

	/** A blank name would leave the chat card with no heading, so it goes back to the default. */
	function updateUnidentifiedName(input) {
		const name = input.value.trim() || item.system.schema.fields.unidentifiedName.initial;
		input.value = name;
		item.update({ 'system.unidentifiedName': name });
	}

	function updateObjectSizeType(newSelection) {
		item.update({
			'system.objectSizeType': newSelection,
		});
	}

	function updateWeaponProperties(newSelection) {
		const currentProperties = item.reactive?.system?.properties?.selected ?? [];

		if (currentProperties.includes(newSelection)) {
			item.update({
				'system.properties.selected': currentProperties.filter(
					(property) => property !== newSelection,
				),
			});

			return;
		}

		item.update({
			'system.properties.selected': [...currentProperties, newSelection],
		});
	}

	const { objectTypes, objectSizeTypes, weaponProperties } = CONFIG.NIMBLE;

	let { item, sheet } = $props();
	const isGM = game.user?.isGM === true;
	const shownName = $derived.by(() => {
		const shown = userItemName(item.reactive);
		return shown === item.reactive.name ? null : shown;
	});

	const navigation = [
		{
			component: descriptionTab,
			icon: 'fa-solid fa-file-lines',
			tooltip: 'Description',
			name: 'description',
		},
		{
			component: configTab,
			icon: 'fa-solid fa-gears',
			tooltip: 'Config',
			name: 'config',
		},
		{
			component: activationConfigTab,
			icon: 'fa-solid fa-play',
			tooltip: 'Activation',
			name: 'activationConfig',
		},
		{
			component: effectsTab,
			icon: 'fa-solid fa-heart-pulse',
			tooltip: 'NIMBLE.itemEffectsTab.tab',
			name: 'effects',
		},
		{
			component: rulesTab,
			icon: 'fa-solid fa-bolt',
			tooltip: 'Rules',
			name: 'rules',
		},
		{
			component: macroTab,
			icon: 'fa-solid fa-terminal',
			tooltip: 'Macro',
			name: 'macro',
		},
	];

	let currentTab = $state(navigation[0]);
	let thrownRange = $derived(item.reactive.system.properties.thrownRange ?? 0);

	let strengthRequirement = $derived(
		item.reactive.system.properties.strengthRequirement.value ?? 0,
	);
	let strengthRequirementOverridesTwoHanded = $derived(
		item.reactive.system.properties.strengthRequirement.overridesTwoHanded,
	);

	let objectType = $derived(item.reactive.system.objectType);
	let objectSizeType = $derived(item.reactive.system.objectSizeType);

	setContext(
		'document',
		untrack(() => item),
	);
	setContext(
		'application',
		untrack(() => sheet),
	);
</script>

{#snippet activationConfigTab()}
	<ItemActivationConfigTab></ItemActivationConfigTab>
{/snippet}

{#snippet configTab()}
	<section class="nimble-sheet__body nimble-sheet__body--item">
		<div>
			<header class="nimble-section-header">
				<h3 class="nimble-heading" data-heading-variant="section">Identifier</h3>
			</header>

			<IdentifierField {item} />
		</div>

		{#if isGM}
			<div>
				<header class="nimble-section-header">
					<h3 class="nimble-heading" data-heading-variant="section">
						{localize('NIMBLE.objectSheet.identification')}
					</h3>
				</header>

				<label class="nimble-field">
					<input
						type="checkbox"
						checked={item.reactive.system.identified}
						onchange={({ target }) => item.update({ 'system.identified': target.checked })}
					/>

					<span class="nimble-heading nimble-field__label" data-heading-variant="field">
						{localize('NIMBLE.objectSheet.identified')}

						<i
							class="nimble-field__hint-icon fa-solid fa-circle-info"
							data-tooltip={localize('NIMBLE.objectSheet.identifiedHint')}
							data-tooltip-direction="UP"
						></i>
					</span>
				</label>

				<label class="nimble-field nimble-field--column">
					<span class="nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.objectSheet.unidentifiedName')}
					</span>

					<input
						type="text"
						value={item.reactive.system.unidentifiedName}
						onchange={({ target }) => updateUnidentifiedName(target)}
					/>
				</label>
			</div>
		{/if}

		<div>
			<header class="nimble-section-header">
				<h3 class="nimble-heading" data-heading-variant="section">
					{localize('NIMBLE.objectSheet.price')}
				</h3>
			</header>

			<div class="nimble-price-field">
				<input
					class="nimble-price-field__value"
					type="number"
					min="0"
					step="1"
					value={item.reactive.system.price?.value ?? 0}
					onchange={({ target }) =>
						item.update({
							'system.price.value': Number(target.value),
						})}
				/>

				<select
					class="nimble-price-field__denomination"
					value={item.reactive.system.price?.denomination ?? 'gp'}
					onchange={({ target }) =>
						item.update({
							'system.price.denomination': target.value,
						})}
				>
					<option value="cp">{localize('NIMBLE.currencyAbbreviations.cp')}</option>
					<option value="sp">{localize('NIMBLE.currencyAbbreviations.sp')}</option>
					<option value="gp">{localize('NIMBLE.currencyAbbreviations.gp')}</option>
				</select>
			</div>
		</div>

		<div>
			<header class="nimble-section-header">
				<h3 class="nimble-heading" data-heading-variant="section">General Configuration</h3>
			</header>

			<div class="nimble-field nimble-field--column">
				<span class="nimble-heading" data-heading-variant="field"> Object Type </span>

				<TagGroup
					options={getObjectTypeOptions()}
					selectedOptions={[item.reactive.system.objectType]}
					toggleOption={updateObjectType}
				/>
			</div>

			{#if objectType === 'armor'}
				<div class="nimble-field nimble-field--column">
					<span class="nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.objectSheet.armorType')}
						<i
							class="nimble-field__hint-icon fa-solid fa-circle-info"
							data-tooltip={localize('NIMBLE.objectSheet.armorTypeHint')}
						></i>
					</span>

					<TagGroup
						options={getArmorTypeOptions()}
						selectedOptions={[item.reactive.system.armorType]}
						toggleOption={updateArmorType}
					/>
				</div>
			{/if}

			<div class="nimble-field nimble-field--column">
				<span class="nimble-heading" data-heading-variant="field"> Object Size Type </span>

				<TagGroup
					options={getObjectSizeTypeOptions()}
					selectedOptions={[item.reactive.system.objectSizeType]}
					toggleOption={updateObjectSizeType}
				/>
			</div>

			{#if objectSizeType === 'slots'}
				<div class="nimble-field nimble-field--column">
					<span class="nimble-heading" data-heading-variant="field">
						Inventory Slots

						<i
							class="nimble-field__hint-icon fa-solid fa-circle-info"
							data-tooltip="How many slots this item takes up. Enter 0.5 for potions."
							data-tooltip-direction="UP"
						></i>
					</span>

					<input
						type="number"
						value={item.reactive.system.slotsRequired || 0}
						onchange={({ target }) =>
							item.update({
								'system.slotsRequired': target.value,
							})}
						disabled={objectSizeType != 'slots'}
					/>
				</div>

				<div class="nimble-field nimble-field--column">
					<span class="nimble-heading" data-heading-variant="field">
						{localize('NIMBLE.inventory.stowedSlotsRequired')}

						<i
							class="nimble-field__hint-icon fa-solid fa-circle-info"
							data-tooltip={localize('NIMBLE.inventory.stowedSlotsRequiredHint')}
							data-tooltip-direction="UP"
						></i>
					</span>

					<input
						type="number"
						min="0"
						step="0.5"
						value={item.reactive.system.stowedSlotsRequired ?? ''}
						onchange={({ target }) => updateStowedSlotsRequired(target.value)}
					/>
				</div>
			{/if}

			{#if objectSizeType === 'stackable'}
				<div class="nimble-field nimble-field--column">
					<span class="nimble-heading" data-heading-variant="field">
						Stack Size

						<i
							class="nimble-field__hint-icon fa-solid fa-circle-info"
							data-tooltip="How many of this item can fit into a single stack."
							data-tooltip-direction="UP"
						></i>
					</span>

					<input
						type="number"
						min="2"
						step="1"
						value={item.reactive.system.stackSize || 2}
						onchange={({ target }) =>
							item.update({
								'system.stackSize': target.value,
							})}
						disabled={objectSizeType != 'stackable'}
					/>
				</div>
			{/if}
		</div>

		<ObjectContainerConfig />

		{#if objectType === 'weapon'}
			{@const itemWeaponProperties = item.reactive?.system?.properties?.selected ?? []}

			<div>
				<header class="nimble-section-header">
					<h3 class="nimble-heading" data-heading-variant="section">Weapon Configuration</h3>
				</header>

				<div class="nimble-field" data-field-variant="stacked">
					<span class="nimble-heading nimble-field__label" data-heading-variant="field">
						Weapon Properties
					</span>

					<TagGroup
						options={getWeaponPropertyOptions()}
						selectedOptions={itemWeaponProperties}
						toggleOption={updateWeaponProperties}
					/>
				</div>
			</div>

			{#if itemWeaponProperties?.includes('range')}
				<RangeConfig {item} />
			{/if}

			{#if itemWeaponProperties?.includes('reach')}
				<ReachConfig {item} />
			{/if}

			{#if itemWeaponProperties?.includes('twoHanded')}
				<div>
					<header class="nimble-section-header">
						<h3 class="nimble-heading" data-heading-variant="section">Strength Requirement</h3>
					</header>

					<input
						type="number"
						value={strengthRequirement}
						onchange={({ target }) =>
							item.update({
								'system.properties.strengthRequirement.value': target?.value,
							})}
					/>

					<label class="nimble-field">
						<input
							type="checkbox"
							checked={strengthRequirementOverridesTwoHanded}
							onchange={({ target }) =>
								item.update({
									'system.properties.strengthRequirement.overridesTwoHanded': target.checked,
								})}
						/>

						<span class="nimble-heading nimble-field__label" data-heading-variant="field">
							Strength Requirement Overrides 2-Handed
						</span>
					</label>
				</div>
			{/if}

			{#if itemWeaponProperties?.includes('thrown')}
				<div>
					<header class="nimble-section-header">
						<h3 class="nimble-heading" data-heading-variant="section">Thrown Range</h3>
					</header>

					<input
						type="number"
						value={thrownRange}
						onchange={({ target }) =>
							item.update({
								'system.properties.thrownRange': target?.value,
							})}
					/>
				</div>
			{/if}
		{/if}
	</section>
{/snippet}

{#snippet descriptionTab()}
	<ObjectDescriptionTab></ObjectDescriptionTab>
{/snippet}

{#snippet macroTab()}
	<ItemMacroTab></ItemMacroTab>
{/snippet}

{#snippet effectsTab()}
	<ItemEffectsTab />
{/snippet}

{#snippet rulesTab()}
	<ItemRulesTab></ItemRulesTab>
{/snippet}

<header class="nimble-sheet__header nimble-window__head">
	<WindowHead
		img={item.reactive.img}
		tileLabel={localize('NIMBLE.prompts.changeItemImage')}
		ontile={(event) => updateDocumentImage(item, { shiftKey: event.shiftKey })}
	>
		{#snippet name()}<ItemHeader
				{item}
				placeholder={localize('NIMBLE.itemNamePlaceholder.object')}
				{shownName}
			/>{/snippet}
	</WindowHead>
</header>

<ItemTabs bind:currentTab {navigation} />

{@render currentTab.component()}

<style lang="scss">
	.nimble-price-field {
		display: flex;
		align-items: center;
		gap: 0.5rem;

		&__value {
			flex: 1;
		}

		&__denomination {
			flex: 0 0 auto;
			width: auto;
		}
	}
</style>
