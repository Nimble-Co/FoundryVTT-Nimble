<!--
@component
The Transform window: the actor, the creature that it turns into, what changes, and under Advanced the Numbers, the
HP of the Form, the features, spells and items that stay, the Look, and what stays at the end.
-->
<script lang="ts">
	import type { TransformDialogProps } from '#types/components/TransformDialog.d.ts';
	import localize from '#utils/localize.js';
	import { TRANSFORM } from '#utils/transformation/transformControls.js';
	import GroupHeading from '#view/actorSheets/parts/GroupHeading.svelte';
	import SettingLine from '#view/actorSheets/parts/SettingLine.svelte';
	import ViewSwitch from '#view/actorSheets/parts/ViewSwitch.svelte';
	import RollWindow from './components/RollWindow.svelte';
	import { createTransformDialogState } from './transformDialogState.svelte.js';

	let { actor, creature, dialog }: TransformDialogProps = $props();

	const TEXT = 'NIMBLE.transformation';
	const NUMBERS = `${TEXT}.numbers`;
	const view = createTransformDialogState(() => ({ actor, creature, dialog }));
	const uid = $props.id();
	let dragOver = $state(false);
</script>

{#snippet portrait({ name, img, info }: { name: string; img?: string; info: string })}
	<img src={img} alt="" />
	<span class="who"><b>{name}</b><small>{info}</small></span>
{/snippet}

<RollWindow
	title={view.title}
	img={view.actor.img}
	icon={TRANSFORM.icon}
	rollLabel={localize(TRANSFORM.label)}
	rollIcon={TRANSFORM.icon}
	rollDisabledReason={view.disabledReason}
	onroll={view.transform}
	oncancel={view.cancel}
>
	<div class="turn">
		<div class="own">{@render portrait(view.actor)}</div>
		<i class="arrow fa-solid fa-arrow-right"></i>
		<div
			class="box"
			class:empty={!view.creature}
			class:over={dragOver}
			role="group"
			aria-label={view.creature?.name ?? localize(`${TEXT}.dragHere`)}
			ondragover={(event) => {
				event.preventDefault();
				dragOver = true;
			}}
			ondragleave={() => {
				dragOver = false;
			}}
			ondrop={(event) => {
				dragOver = false;
				void view.drop(event);
			}}
		>
			{#if view.creature}
				{@render portrait(view.creature)}
				<button
					type="button"
					class="nimble-u-reset-button remove"
					aria-label={localize(`${TEXT}.removeCreature`, { name: view.creature.name })}
					data-tooltip={localize(`${TEXT}.removeCreature`, { name: view.creature.name })}
					onclick={view.clear}><i class="fa-solid fa-xmark"></i></button
				>
			{:else}
				<i class="fa-solid fa-arrow-down-to-bracket"></i>{localize(`${TEXT}.dragHere`)}
			{/if}
		</div>
	</div>

	{#if view.advanced}
		<div class="preset-line">
			<p class="preset">
				{localize(`${TEXT}.preset`)}
				<b>{view.presets.find(({ checked }) => checked)?.name}</b>
			</p>
			{#if view.canSavePreset}
				<button
					type="button"
					class="nimble-u-reset-button save"
					onclick={() => void view.savePreset()}
				>
					<i class="fa-solid fa-floppy-disk"></i>{localize(`${TEXT}.presets.saveAsPreset`)}
				</button>
			{/if}
		</div>
	{:else}
		<div role="radiogroup" aria-label={localize(`${TEXT}.whatChanges`)}>
			<GroupHeading label={localize(`${TEXT}.whatChanges`)} flush />
			{#each view.presets as { id, name, description, checked, deletable } (id)}
				<div class="preset-row">
					<label class="choice">
						<input
							type="radio"
							name="{uid}-preset"
							value={id}
							{checked}
							onchange={() => view.choosePreset(id)}
						/>
						<span class="who">
							<b>{name}</b>
							<small>{description}</small>
						</span>
					</label>
					{#if deletable}
						<button
							type="button"
							class="nimble-u-reset-button delete"
							aria-label={localize(`${TEXT}.presets.delete`, { name })}
							data-tooltip={localize(`${TEXT}.presets.delete`, { name })}
							onclick={() => void view.deletePreset(id)}><i class="fa-solid fa-trash"></i></button
						>
					{/if}
				</div>
			{/each}
		</div>
		{#if view.summary}
			<div>
				<GroupHeading label={view.summary.heading} flush />
				<p class="summary">
					{#each view.summary.lines as { label, value } (label)}
						<span><span class="label">{label}</span> <span class="value">{value}</span></span>
					{/each}
				</p>
			</div>
		{/if}
	{/if}

	<button
		type="button"
		class="nimble-u-reset-button advanced"
		aria-expanded={view.advanced}
		onclick={view.toggleAdvanced}
	>
		<i class="fa-solid fa-chevron-{view.advanced ? 'down' : 'right'}"></i>
		{localize(`${TEXT}.advanced`)}
	</button>

	{#if view.advanced}
		<div>
			<GroupHeading label={localize(`${NUMBERS}.heading`)} flush />
			<p class="help">{view.numbersHelp}</p>
			<table class="numbers">
				<thead>
					<tr>
						<td></td>
						<th scope="col">{localize(`${NUMBERS}.keep`)}</th>
						<th scope="col">{localize(`${NUMBERS}.higher`)}</th>
						<th scope="col">{view.resultHeading}</th>
					</tr>
				</thead>
				<tbody>
					{#each view.numbers as { row, label, keep, higher, locked, result } (row)}
						<tr>
							<th scope="row">{label}</th>
							<td>
								<label class="check" class:locked>
									<input
										type="checkbox"
										checked={keep}
										disabled={locked}
										aria-label={localize(`${NUMBERS}.keepRow`, { row: label })}
										onchange={(event) => view.tick(row, 'keep', event.currentTarget.checked)}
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
											onchange={(event) => view.tick(row, 'higher', event.currentTarget.checked)}
										/>
									</label>
								{/if}
							</td>
							<td class="result">{result}</td>
						</tr>
					{/each}
				</tbody>
			</table>
			{#if view.heroCreatureNote}
				<p class="help note">{view.heroCreatureNote}</p>
			{/if}
		</div>
		{#if view.hpPart}
			{@const { heading, max, custom, endAtZero, extraDamage } = view.hpPart}
			<div class="settings">
				<GroupHeading label={heading} flush />
				<SettingLine label={max.label}>
					<ViewSwitch
						label={max.label}
						value={max.value}
						options={max.options}
						onchange={(next) => view.chooseMaxHp(next as typeof max.value)}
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
							oninput={(event) => view.setFormula(event.currentTarget.value)}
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
						onchange={(event) => view.setEndAtZero(event.currentTarget.checked)}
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
						onchange={(event) => view.setExtraDamage(event.currentTarget.checked)}
					/>
				</SettingLine>
			</div>
		{/if}
		<div>
			<GroupHeading label={localize(`${TEXT}.keep.heading`)} flush />
			<p class="help">{view.keep.help}</p>
			<div class="groups">
				{#each view.keep.groups as { group, label, count, kept, mixed, open, items } (group)}
					<div class="group">
						<label class="check">
							<input
								type="checkbox"
								checked={kept}
								indeterminate={mixed}
								onchange={(event) => view.keepGroup(group, event.currentTarget.checked)}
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
								onclick={() => view.toggleGroup(group)}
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
										onchange={(event) => view.keepItem(group, item.id, event.currentTarget.checked)}
									/>
									{item.name}
								</label>
							{/each}
						</div>
					{/if}
				{/each}
			</div>
		</div>
		{#if view.abilities}
			{@const { heading, boxes, actionCost } = view.abilities}
			<div class="settings">
				<GroupHeading label={heading} flush />
				<div class="kept abilities">
					{#each boxes as { kind, label, on } (kind)}
						<label class="check">
							<input
								type="checkbox"
								checked={on}
								onchange={(event) => view.tickAbility(kind, event.currentTarget.checked)}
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
							onchange={(event) => view.setActionCost(event.currentTarget.valueAsNumber)}
						/>
					</SettingLine>
				{/if}
			</div>
		{/if}
		<div>
			<GroupHeading label={localize(`${TEXT}.look.heading`)} flush />
			{#each view.look as { part, label, value, options } (part)}
				<div class="line">
					<span>{label}</span>
					<ViewSwitch {label} {value} {options} onchange={(next) => view.choose(part, next)} />
				</div>
			{/each}
		</div>
		<div>
			<GroupHeading label={localize(`${TEXT}.atEnd.heading`)} flush />
			<p class="help">{view.atEnd.help}</p>
			<div class="kept">
				{#each view.atEnd.boxes as { value, label, kept } (value)}
					<label class="check">
						<input
							type="checkbox"
							checked={kept}
							onchange={(event) => view.keepAtEnd(value, event.currentTarget.checked)}
						/>
						{label}
					</label>
				{/each}
			</div>
		</div>
	{/if}
</RollWindow>

<style>
	.turn {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto minmax(0, 1.2fr);
		align-items: center;
		gap: 8px;
	}
	.own,
	.box {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		padding: 5px 0 5px 5px;
	}
	.box {
		min-height: 54px;
		border: 1px solid var(--nimble-ui-ring);
		border-radius: 4px;
	}
	.box.empty {
		justify-content: center;
		padding-right: 5px;
		border-style: dashed;
		font-size: 0.812rem;
		font-weight: 600;
		color: var(--nimble-ui-ink-muted);
	}
	.box.over {
		border-color: var(--nimble-ui-highlight);
		background: var(--nimble-ui-hover);
	}
	img {
		flex: none;
		width: 42px;
		height: 42px;
		border: 0;
		border-radius: 4px;
		object-fit: cover;
		object-position: top;
	}
	.arrow {
		font-size: 0.812rem;
		color: var(--nimble-ui-ink-dim);
	}
	.who {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		overflow-wrap: anywhere;
	}
	b {
		font-weight: 700;
		line-height: 1.2;
	}
	.turn b {
		font-size: 0.906rem;
	}
	small {
		font-size: 0.781rem;
		font-weight: 500;
		line-height: 1.3;
		color: var(--nimble-ui-ink-muted);
	}
	.remove {
		flex: none;
		width: 24px;
		height: 24px;
		margin: 0 4px 0 -4px;
		border-radius: 4px;
		color: var(--nimble-ui-ink-dim);
	}
	.remove:hover {
		color: var(--nimble-ui-ink);
		background: var(--nimble-ui-hover);
	}
	.preset-row {
		display: flex;
		align-items: flex-start;
		gap: 4px;
	}
	.choice {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: flex-start;
		gap: 8px;
		padding: 6px;
		border-radius: 4px;
		font-size: 0.844rem;
		color: var(--nimble-ui-ink);
		cursor: pointer;
	}
	.choice:hover {
		background: var(--nimble-ui-hover);
	}
	.choice:has(input:checked) {
		background: color-mix(in srgb, var(--nimble-crimson) 15%, transparent);
	}
	.choice input {
		appearance: none;
		flex: none;
		display: grid;
		place-items: center;
		width: 13px;
		height: 13px;
		margin: 1px 0 0;
		border: 0;
		border-radius: 50%;
		background: transparent;
		box-shadow: inset 0 0 0 1.5px var(--nimble-ui-ink-dim);
	}
	.choice input:checked {
		background: var(--nimble-crimson);
		box-shadow: none;
	}
	.choice input:focus-visible {
		outline: 2px solid var(--nimble-crimson);
		outline-offset: 2px;
	}
	.choice input::before {
		content: none;
	}
	.choice input::after {
		content: '';
		position: static;
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background: var(--nimble-ui-fill-ink);
		opacity: 0;
	}
	.choice input:checked::after {
		opacity: 1;
	}
	.delete {
		flex: none;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		margin-top: 4px;
		border-radius: 4px;
		font-size: 0.75rem;
		color: var(--nimble-ui-ink-dim);
	}
	.delete:hover,
	.save:hover {
		background: var(--nimble-ui-hover);
	}
	.summary {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 14px;
		margin: 0;
		padding: 6px 8px;
		border-radius: 4px;
		background: var(--nimble-ui-hover);
		font-size: 0.812rem;
	}
	.summary > span {
		display: flex;
		gap: 4px;
	}
	.summary .label {
		font-weight: 500;
		color: var(--nimble-ui-ink-dim);
	}
	.summary .value {
		font-weight: 700;
		color: var(--nimble-ui-ink);
	}
	.preset-line {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 8px;
	}
	.save {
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
	.preset {
		margin: 0;
		font-size: 0.812rem;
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
