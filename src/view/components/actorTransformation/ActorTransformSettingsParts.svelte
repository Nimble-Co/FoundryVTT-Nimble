<!--
@component
The Advanced parts of the settings of a Form: Numbers, the HP of the Form, the features, spells and items that stay,
the creature's abilities, the Look, and what stays at the end. The Transform window and the Form tab of an effect
use it. The Transform window shows one part at a time (`only`), with no heading, under its row. The Form tab shows no result column and gives extra parts after the keep groups and the abilities. A Form
with no creature shows only the keep groups and the end.
-->
<script lang="ts">
	import type {
		ActorTransformSettingsPart,
		ActorTransformSettingsPartsProps,
	} from '#types/components/ActorTransformDialog.d.ts';
	import localize from '#utils/localize.js';
	import GroupHeading from '#view/actorSheets/parts/GroupHeading.svelte';
	import SettingLine from '#view/actorSheets/parts/SettingLine.svelte';
	import ViewSwitch from '#view/actorSheets/parts/ViewSwitch.svelte';

	let {
		parts,
		controls,
		showResults = true,
		saveOnChange = false,
		afterKeep,
		afterAbilities,
		hasCreature = true,
		only,
	}: ActorTransformSettingsPartsProps = $props();

	const TEXT = 'NIMBLE.transformation';
	const NUMBERS = `${TEXT}.numbers`;
	const uid = $props.id();
	const show = (part: ActorTransformSettingsPart) => !only || only === part;
</script>

{#snippet heading(label: string)}
	{#if !only}<GroupHeading {label} flush />{/if}
{/snippet}

{#if hasCreature && show('numbers')}
	<div>
		{@render heading(localize(`${NUMBERS}.heading`))}
		<p class="help">{parts.numbersHelp}</p>
		<table class="numbers" class:no-results={!showResults} data-look="plain">
			<thead>
				<tr>
					<td></td>
					<th scope="col">{localize(`${NUMBERS}.keep`)}</th>
					<th scope="col">{localize(`${NUMBERS}.higher`)}</th>
					{#if showResults}<th scope="col">{parts.resultHeading}</th>{/if}
				</tr>
			</thead>
			<tbody>
				{#each parts.numbers as { row, label, keep, higher, locked, result } (row)}
					<tr>
						<th scope="row">{label}</th>
						<td>
							<label class="check" class:locked>
								<input
									type="checkbox"
									checked={keep}
									disabled={locked}
									aria-label={localize(`${NUMBERS}.keepRow`, { row: label })}
									onchange={(event) => controls.tick(row, 'keep', event.currentTarget.checked)}
								/>
							</label>
						</td>
						<td>
							{#if higher !== undefined}
								<label class="check" class:locked>
									<input
										type="checkbox"
										checked={higher}
										disabled={locked}
										aria-label={localize(`${NUMBERS}.higherRow`, { row: label })}
										onchange={(event) => controls.tick(row, 'higher', event.currentTarget.checked)}
									/>
								</label>
							{/if}
						</td>
						{#if showResults}<td class="result">{result}</td>{/if}
					</tr>
				{/each}
			</tbody>
		</table>
		{#if parts.heroCreatureNote}
			<p class="help note">{parts.heroCreatureNote}</p>
		{/if}
	</div>
	{#if parts.hpPart}
		{@const { heading: hpHeading, max, custom, endAtZero, extraDamage } = parts.hpPart}
		<div class="settings">
			<GroupHeading label={hpHeading} flush />
			<SettingLine label={max.label}>
				<ViewSwitch
					label={max.label}
					value={max.value}
					options={max.options}
					onchange={(next) => controls.chooseMaxHp(next as typeof max.value)}
				/>
			</SettingLine>
			{#if custom}
				<SettingLine id="{uid}-formula" label={custom.label} hint={custom.hint}>
					<input
						id="{uid}-formula"
						type="text"
						class="value wide"
						value={custom.formula}
						aria-describedby="{uid}-formula-hint"
						oninput={(event) => {
							if (!saveOnChange) controls.setFormula(event.currentTarget.value);
						}}
						onchange={(event) => {
							if (saveOnChange) controls.setFormula(event.currentTarget.value);
						}}
					/>
				</SettingLine>
			{/if}
			<SettingLine id="{uid}-end" label={endAtZero.label} hint={endAtZero.hint}>
				<input
					id="{uid}-end"
					type="checkbox"
					role="switch"
					checked={endAtZero.on}
					aria-describedby="{uid}-end-hint"
					onchange={(event) => controls.setEndAtZero(event.currentTarget.checked)}
				/>
			</SettingLine>
			<SettingLine id="{uid}-extra" label={extraDamage.label} hint={extraDamage.hint}>
				<input
					id="{uid}-extra"
					type="checkbox"
					role="switch"
					checked={extraDamage.on}
					disabled={extraDamage.disabled}
					aria-describedby="{uid}-extra-hint"
					onchange={(event) => controls.setExtraDamage(event.currentTarget.checked)}
				/>
			</SettingLine>
		</div>
	{/if}
{/if}
{#if show('keep')}
	<div>
		{@render heading(localize(`${TEXT}.keep.heading`))}
		<p class="help">{parts.keep.help}</p>
		<div class="groups">
			{#each parts.keep.groups as { group, label, count, kept, mixed, open, items } (group)}
				<div class="group">
					<label class="check">
						<input
							type="checkbox"
							checked={kept}
							indeterminate={mixed}
							onchange={(event) => controls.keepGroup(group, event.currentTarget.checked)}
						/>
						{label}
					</label>
					{#if count !== null}
						<button
							type="button"
							class="nimble-u-reset-button show-items"
							aria-expanded={open}
							aria-label={localize(`${TEXT}.keep.itemsOf`, { group: label })}
							data-tooltip={localize(`${TEXT}.keep.itemsOf`, { group: label })}
							onclick={() => controls.toggleGroup?.(group)}
						>
							{count}<i class="fa-solid fa-chevron-{open ? 'up' : 'down'}"></i>
						</button>
					{/if}
				</div>
				{#if open && items.length}
					<div class="items" role="group" aria-label={label}>
						{#each items as item (item.id)}
							<label class="check">
								<input
									type="checkbox"
									checked={item.kept}
									onchange={(event) =>
										controls.keepItem?.(group, item.id, event.currentTarget.checked)}
								/>
								{item.name}
							</label>
						{/each}
					</div>
				{/if}
			{/each}
		</div>
		{@render afterKeep?.()}
	</div>
{/if}
{#if hasCreature}
	{#if parts.abilities && show('abilities')}
		{@const { heading: abilitiesHeading, help, boxes, actionCost } = parts.abilities}
		<div class="settings">
			{@render heading(abilitiesHeading)}
			{#if help}<p class="help">{help}</p>{/if}
			<div class="kept abilities">
				{#each boxes as { kind, label, on } (kind)}
					<label class="check">
						<input
							type="checkbox"
							checked={on}
							onchange={(event) => controls.tickAbility(kind, event.currentTarget.checked)}
						/>
						{label}
					</label>
				{/each}
			</div>
			{#if actionCost}
				<SettingLine id="{uid}-cost" label={actionCost.label} hint={actionCost.hint}>
					<input
						id="{uid}-cost"
						type="number"
						class="value"
						min="0"
						step="1"
						value={actionCost.value}
						disabled={actionCost.disabled}
						aria-describedby="{uid}-cost-hint"
						onchange={(event) => controls.setActionCost(event.currentTarget.valueAsNumber)}
					/>
				</SettingLine>
			{/if}
		</div>
	{/if}
	{#if show('abilities')}{@render afterAbilities?.()}{/if}
	{#if show('look')}
		<div>
			{@render heading(localize(`${TEXT}.look.heading`))}
			{#each parts.look as { part, label, value, options } (part)}
				<div class="line">
					<span>{label}</span>
					<ViewSwitch {label} {value} {options} onchange={(next) => controls.choose(part, next)} />
				</div>
			{/each}
		</div>
	{/if}
{/if}
{#if show('atEnd')}
	<div>
		{@render heading(localize(`${TEXT}.atEnd.heading`))}
		<p class="help">{parts.atEnd.help}</p>
		<div class="kept">
			{#each parts.atEnd.boxes as { value, label, kept } (value)}
				<label class="check">
					<input
						type="checkbox"
						checked={kept}
						onchange={(event) => controls.keepAtEnd(value, event.currentTarget.checked)}
					/>
					{label}
				</label>
			{/each}
		</div>
	</div>
{/if}

<style>
	/* The check boxes of the roll window, also outside it. */
	.check {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 28px;
		font-size: 0.812rem;
		font-weight: 600;
		color: var(--nimble-ui-ink);
		cursor: pointer;
	}
	.check input[type='checkbox'] {
		appearance: none;
		flex: none;
		position: relative;
		width: 18px;
		height: 18px;
		margin: 0;
		border: 1px solid var(--nimble-ui-ring);
		border-radius: 3px;
		background: var(--nimble-ui-well);
		box-shadow: none;
		cursor: pointer;
	}
	.check:hover input[type='checkbox'] {
		border-color: var(--nimble-ui-highlight);
	}
	.check input[type='checkbox']:focus-visible {
		outline: 2px solid var(--nimble-ui-focus);
		outline-offset: 1px;
	}
	.check input[type='checkbox']::before,
	.check input[type='checkbox']::after {
		content: none;
	}
	.check input[type='checkbox']:checked::after {
		content: '';
		position: absolute;
		top: 2px;
		left: 5px;
		width: 6px;
		height: 10px;
		border: solid var(--nimble-ui-highlight);
		border-width: 0 2px 2px 0;
		border-radius: 0;
		transform: rotate(45deg);
	}
	.check input[type='checkbox']:indeterminate::after {
		content: '';
		position: absolute;
		top: 7px;
		left: 3px;
		width: 10px;
		height: 2px;
		background: var(--nimble-ui-highlight);
	}
	.check input[type='checkbox']:disabled {
		cursor: default;
	}
	.help {
		margin: 0 0 4px;
		font-size: 0.812rem;
		font-weight: 500;
		line-height: 1.4;
		color: var(--nimble-ui-ink);
	}
	.note {
		margin: 4px 0 0;
		color: var(--nimble-ui-ink-muted);
	}
	.numbers {
		width: 100%;
		margin: 0;
		border: 0;
		border-collapse: collapse;
		background: none;
		font-size: 0.812rem;
		font-weight: 500;
	}
	.numbers thead,
	.numbers tr {
		border: 0;
		background: none;
	}
	.numbers th,
	.numbers td {
		padding: 2px 4px 2px 0;
		border: 0;
		background: none;
		text-align: left;
		text-shadow: none;
		vertical-align: middle;
		color: var(--nimble-ui-ink);
	}
	.numbers thead th {
		font-weight: 700;
		white-space: nowrap;
	}
	.numbers tbody th {
		width: 30%;
		font-weight: 500;
	}
	.numbers.no-results tbody th {
		width: auto;
	}
	.numbers :is(th, td):nth-child(2) {
		width: 2.75rem;
		text-align: center;
	}
	.numbers :is(th, td):nth-child(3) {
		width: 4.75rem;
		text-align: center;
	}
	.numbers .check {
		justify-content: center;
	}
	.numbers .locked {
		cursor: default;
		opacity: 0.55;
	}
	.numbers .locked input {
		cursor: default;
	}
	.result {
		line-height: 1.3;
		color: var(--nimble-ui-ink);
	}
	.settings :global(.line) {
		padding-inline: 0;
	}
	.groups {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-auto-flow: row dense;
		gap: 4px 12px;
		font-size: 0.812rem;
		font-weight: 500;
	}
	.group {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		min-width: 0;
		min-height: 24px;
	}
	.group .check {
		min-width: 0;
	}
	.show-items {
		flex: none;
		display: flex;
		align-items: center;
		gap: 6px;
		min-height: 24px;
		padding: 0 4px;
		border-radius: 4px;
		font-variant-numeric: tabular-nums;
		color: var(--nimble-ui-ink);
	}
	.show-items:hover {
		background: var(--nimble-ui-hover);
	}
	.show-items i {
		font-size: 0.688rem;
		color: var(--nimble-ui-ink-dim);
	}
	.items {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 4px 12px;
		padding: 4px 0 4px 20px;
		border-left: 2px solid var(--nimble-ui-ring);
	}
	.kept {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 4px 12px;
		font-size: 0.812rem;
		font-weight: 500;
	}
	.abilities {
		grid-template-rows: repeat(2, auto);
		grid-auto-flow: column;
	}
	.line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 4px 12px;
		min-height: 36px;
		font-size: 0.812rem;
		font-weight: 500;
	}
</style>
