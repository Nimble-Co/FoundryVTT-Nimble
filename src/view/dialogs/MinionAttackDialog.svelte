<script lang="ts">
	import type { MinionAttackDialogProps } from '#types/components/MinionAttackDialog.d.ts';
	import localize from '#utils/localize.ts';
	import { getTargetTokenName } from '#utils/tokens/tokenTargetLookup.ts';
	import { createMinionAttackDialogState } from './minionAttackDialogState.svelte.ts';

	let props: MinionAttackDialogProps = $props();
	const state = createMinionAttackDialogState(() => props);
	const { label, rows } = state;
	const command = $derived(props.command);
</script>

<div class="minion-command">
	{#if state.reviewing}
		<strong>{label('review', { ability: command.sacrificeLabel ?? '' })}</strong>
		<p>{label('consequence')}</p>
		<ul>
			{#each state.sacrifices as row (row.tokenId)}<li>{row.name}</li>{/each}
		</ul>
	{:else}
		<div class="facts">
			<span>{label('moveFirst', { walk: String(command.walk) })}</span>
			<span>{localize('NIMBLE.actorSheet.shared.reach', { distance: String(command.reach) })}</span>
			<span>{label('each', { formula: command.formula })}</span>
			{#if command.limit !== null}<span
					>{label('commandLimit', { limit: String(command.limit) })}</span
				>{/if}
		</div>
		<div class="roster" class:optional={!!command.sacrificeLabel}>
			<div class="line header">
				<label class="check"
					><input
						type="checkbox"
						checked={state.count === rows.length}
						indeterminate={state.count > 0 && state.count < rows.length}
						onchange={(e) => state.include(e.currentTarget.checked)}
					/>{label('allAttack')}</label
				>
				<div class="targets">
					{localize('NIMBLE.chatTargets.targets')}
					<button
						type="button"
						class="icon"
						title={label('useSelected')}
						aria-label={label('useSelected')}
						disabled={!state.count}
						onclick={() => state.useToken(true)}><i class="fa-solid fa-plus"></i></button
					>
					<button
						type="button"
						class="icon"
						title={label('useTarget')}
						aria-label={label('useTarget')}
						disabled={!state.count}
						onclick={() => state.useToken(false)}><i class="fa-solid fa-crosshairs"></i></button
					>
				</div>
				{#if command.sacrificeLabel}<span
						class="option"
						title={label('sacrifice', { name: command.sacrificeLabel })}
						>{command.sacrificeLabel}</span
					>{/if}
			</div>
			{#each rows as row (row.tokenId)}
				{@const aim = label('chooseTarget', { name: row.name })}
				<div
					class="line"
					role="group"
					aria-label={row.name}
					id={state.rowId(row.tokenId)}
					data-attacker={row.tokenId}
					class:located={row.tokenId === state.highlighted}
					onpointerenter={() => state.locate(row.tokenId)}
					onpointerleave={() => state.leave(row.tokenId)}
					onfocusin={() => state.locate(row.tokenId)}
					onfocusout={() => state.leave(row.tokenId)}
				>
					<label class="check">
						<input
							type="checkbox"
							aria-label={label('chooseAttacker', { name: row.name })}
							checked={row.included}
							onchange={(e) => state.include(e.currentTarget.checked, row)}
						/>
						{#if row.img}<img src={row.img} alt="" />{/if}
						{row.name}
					</label>
					<div class="targets">
						{#if row.targetId}
							{@const target = getTargetTokenName(row.targetId)}
							<button
								class="chip"
								type="button"
								title={target}
								aria-label={label('removeTarget', { name: row.name, target })}
								onclick={() => {
									row.targetId = '';
									state.resetPicker();
								}}><span>{target}</span><i class="fa-solid fa-xmark"></i></button
							>
						{/if}
						<button
							class="icon aim"
							type="button"
							disabled={!row.included}
							aria-label={aim}
							title={aim}
							onclick={() => state.useToken(false, row)}
							><i class="fa-solid fa-crosshairs"></i></button
						>
					</div>
					{#if command.sacrificeLabel}
						<label
							class="check option"
							title={label('sacrifice', { name: command.sacrificeLabel })}
						>
							<input
								type="checkbox"
								aria-label={label('sacrificeFor', {
									ability: command.sacrificeLabel,
									name: row.name,
								})}
								disabled={!row.included}
								bind:checked={row.sacrifice}
							/>
						</label>
					{/if}
				</div>
			{/each}
		</div>
		{#if state.note || state.choices.length}
			<div class="picker" role="status">
				{state.note || label('pickOne')}
				{#each state.choices as id (id)}
					<button type="button" onclick={() => state.assign(id)}>{getTargetTokenName(id)}</button>
				{/each}
				<button
					type="button"
					class="icon"
					aria-label={localize('NIMBLE.ui.cancel')}
					onclick={state.resetPicker}><i class="fa-solid fa-xmark"></i></button
				>
			</div>
		{/if}
	{/if}
	<div class="rolls" aria-live="polite">
		{#each state.groups as group (group.targetId)}
			<span
				>{group.targetId ? getTargetTokenName(group.targetId) : label('attackRoll')}
				<i class="fa-solid fa-dice-d20"></i> <strong>{group.formula}</strong></span
			>
		{/each}
		{#if !state.reviewing && rows.some((row) => row.targetId)}<button
				type="button"
				class="clear"
				onclick={state.clear}>{label('clearTargets')}</button
			>{/if}
	</div>
	{#if state.manualPlacement}<div class="hint">{label('manualPlacement')}</div>{/if}
	<div role="status" class="status" class:blocked={!!state.blocked}>
		<i class={state.blocked ? 'fa-solid fa-circle-info' : 'fa-regular fa-circle-check'}></i>
		{state.blocked ||
			[label('attacking', { count: String(state.count) }), state.cost].filter(Boolean).join(' · ')}
	</div>
	<footer>
		<button
			type="button"
			class="attack"
			class:destructive={state.reviewing}
			disabled={!!state.blocked}
			onclick={state.attack}
		>
			<i class="fa-solid fa-swords"></i>{state.reviewing
				? label('confirmAttack', { count: String(state.sacrifices.length) })
				: label('rollAttacks')}
		</button>
		<button type="button" onclick={() => (state.reviewing ? state.back() : props.dialog.close())}
			>{state.reviewing ? label('back') : localize('NIMBLE.ui.cancel')}</button
		>
	</footer>
</div>

<style>
	.minion-command {
		padding: 0 14px 14px;
		color: var(--nimble-ui-ink);
		font-size: 0.93rem;
		line-height: 1.25;
		overflow: auto;
		max-height: 75vh;
	}
	.facts,
	.targets,
	.rolls,
	.picker,
	.status,
	footer,
	label {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.facts,
	.rolls,
	.picker {
		flex-wrap: wrap;
		padding: 10px 0;
		border-bottom: 1px solid var(--nimble-ui-line);
	}
	.facts {
		font-size: 0.86rem;
		color: var(--nimble-ui-ink-muted);
	}
	.facts span:first-child {
		margin-right: auto;
	}
	.facts span + span {
		border-left: 1px solid var(--nimble-ui-line);
		padding-left: 7px;
	}
	.roster {
		max-height: 45vh;
		overflow-y: auto;
		scroll-padding-top: 54px;
	}
	.line {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 40%);
		gap: 4px;
		align-items: center;
		min-height: 42px;
		border-bottom: 1px solid var(--nimble-ui-soft);
		padding: 3px 4px;
		overflow-wrap: anywhere;
	}
	.optional .line {
		grid-template-columns: minmax(0, 1fr) minmax(0, 35%) 20%;
	}
	.header {
		font-weight: bold;
		min-height: 48px;
		position: sticky;
		top: 0;
		z-index: 1;
		background: var(--nimble-ui-raised);
		border-bottom-color: var(--nimble-ui-line);
	}
	label {
		cursor: pointer;
		min-height: 34px;
	}
	input[type='checkbox'] {
		margin: 0 4px 0 0;
		flex: none;
	}
	.option {
		text-align: center;
		justify-content: center;
		font-size: 0.86rem;
	}
	.located {
		border-radius: 4px;
		box-shadow:
			inset 3px 0 var(--nimble-ui-warn),
			inset 0 0 0 1px var(--nimble-ui-warn);
		background: color-mix(in srgb, var(--nimble-ui-warn) 18%, transparent);
	}
	img {
		border: none;
		border-radius: 50%;
		object-fit: cover;
		width: 30px;
		height: 30px;
		flex: none;
	}
	.located img {
		outline: 2px solid var(--nimble-ui-warn);
	}
	.targets {
		justify-content: flex-end;
		font-weight: normal;
		font-size: 0.85rem;
		gap: 4px;
	}
	button {
		color: inherit;
		cursor: pointer;
		border: 1px solid var(--nimble-ui-line);
		background: var(--nimble-ui-well);
		border-radius: 5px;
		display: inline-flex;
		justify-content: center;
		align-items: center;
		gap: 5px;
		padding: 4px 7px;
		line-height: 1.2;
		min-width: 0;
		width: auto;
	}
	button i {
		margin: 0;
	}
	button.icon {
		width: 32px;
		height: 32px;
		flex: none;
	}
	button.aim,
	.clear {
		border-color: transparent;
		background: none;
	}
	button:disabled {
		opacity: 0.45;
		cursor: default;
	}
	button:hover:enabled,
	button:focus-visible {
		border-color: var(--nimble-ui-highlight);
		background: var(--nimble-ui-hover);
	}
	.chip span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.clear {
		margin-left: auto;
		text-decoration: underline;
		font-size: 0.85rem;
	}
	.rolls {
		gap: 8px 16px;
	}
	.rolls i,
	.blocked,
	.hint {
		color: var(--nimble-ui-warn);
	}
	.rolls i {
		margin: 0 3px;
	}
	.hint {
		padding-top: 6px;
		font-size: 0.85rem;
	}
	.status {
		padding: 11px 0;
	}
	.status:not(.blocked) i {
		color: var(--nimble-ui-action);
	}
	footer button {
		flex: 1;
		min-height: 38px;
		font-weight: bold;
	}
	button.attack:enabled {
		background: var(--nimble-ui-warn);
		color: var(--nimble-light-text-color);
	}
	button.destructive:enabled {
		background: var(--nimble-ui-vital);
	}
	button.attack:hover:enabled {
		filter: brightness(1.1);
	}
	@media (max-width: 530px) {
		.line img {
			display: none;
		}
		.targets {
			font-size: 0.76rem;
		}
		.header .targets {
			flex-wrap: wrap;
		}
		.optional .line {
			grid-template-columns: minmax(0, 1fr) minmax(0, 34%) 21%;
		}
	}
</style>
