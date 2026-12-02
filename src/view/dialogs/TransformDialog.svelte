<!--
@component
The Transform window: the actor, the creature that it turns into, what changes, and the Numbers and Look choices under Advanced.
-->
<script lang="ts">
	import type { TransformDialogProps } from '#types/components/TransformDialog.d.ts';
	import localize from '#utils/localize.js';
	import { TRANSFORM } from '#utils/transformation/transformControls.js';
	import GroupHeading from '#view/actorSheets/parts/GroupHeading.svelte';
	import ViewSwitch from '#view/actorSheets/parts/ViewSwitch.svelte';
	import RollWindow from './components/RollWindow.svelte';
	import { createTransformDialogState } from './transformDialogState.svelte.js';

	let { actor, creature, dialog }: TransformDialogProps = $props();

	const TEXT = 'NIMBLE.transformation';
	const NUMBERS = `${TEXT}.numbers`;
	const view = createTransformDialogState(() => ({ actor, creature, dialog }));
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

	{#if view.advanced || view.preset === 'custom'}
		<p class="preset">
			{localize(`${TEXT}.preset`)} <b>{localize(`${TEXT}.presets.${view.preset}.name`)}</b>
		</p>
	{:else}
		<div>
			<GroupHeading label={localize(`${TEXT}.whatChanges`)} flush />
			<label class="choice">
				<input type="radio" name="{actor.uuid}-preset" checked />
				<span class="who">
					<b>{localize(`${TEXT}.presets.lookOnly.name`)}</b>
					<small>{localize(`${TEXT}.presets.lookOnly.description`)}</small>
				</span>
			</label>
		</div>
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
		<div>
			<GroupHeading label={localize(`${TEXT}.look.heading`)} flush />
			{#each view.look as { part, label, value, options } (part)}
				<div class="line">
					<span>{label}</span>
					<ViewSwitch {label} {value} {options} onchange={(next) => view.choose(part, next)} />
				</div>
			{/each}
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
	.choice {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		padding: 6px;
		border-radius: 4px;
		background: color-mix(in srgb, var(--nimble-crimson) 15%, transparent);
		font-size: 0.844rem;
		color: var(--nimble-ui-ink);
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
		background: var(--nimble-crimson);
		box-shadow: none;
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
