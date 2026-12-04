<script lang="ts">
	import type { SavingThrowNode } from '#types/effectTree.js';

	import { untrack } from 'svelte';
	import localize from '#utils/localize.js';
	import { stopSaveRunChanges } from '#utils/rolls/saveRuns.js';
	import { type SaveRunRow, saveRunRows, stopButtonText } from './saveRunRows.ts';

	interface Props {
		node: SavingThrowNode;
		card: {
			flags?: Record<string, unknown>;
			system?: unknown;
			isAuthor?: boolean;
			update?(changes: Record<string, unknown>): Promise<unknown>;
		};
		/** Rolls the next save of the row's creature. */
		rollSave(row: SaveRunRow): void;
	}

	let { node, card, rollSave }: Props = $props();

	// Not reactive: Foundry mounts a new card on each message update.
	const stopText = untrack(() => stopButtonText(node.stopText));
	const rows = untrack(() => saveRunRows(card, node.id, stopText));
	const mayStop = untrack(() => !!game.user?.isGM || card.isAuthor === true);
</script>

{#if rows.length > 0}
	<ul class="nimble-save-runs">
		{#each rows as row (row.key)}
			<li class="nimble-save-runs__row" aria-label={row.name}>
				<img class="nimble-save-runs__img" src={row.img} alt="" />
				<span class="nimble-save-runs__name" data-tooltip={row.name}>{row.name}</span>

				<span class="nimble-save-runs__results">
					{#each row.chips as chip (chip.messageId)}
						<span
							class="nimble-save-runs__chip"
							data-outcome={chip.outcome}
							data-tooltip={chip.label}
							aria-label={chip.label}
							role="img"
						>
							<i class="fa-solid {chip.icon}" aria-hidden="true"></i>
						</span>
					{/each}
				</span>

				{#if row.asksForSave}
					<button
						class="nimble-button"
						type="button"
						data-button-variant="icon"
						aria-label={row.saveLabel}
						data-tooltip={row.saveLabel}
						onclick={() => rollSave(row)}
					>
						<i class="fa-solid fa-dice-d20"></i>
					</button>
				{/if}

				{#if row.stoppable}
					<button
						class="nimble-button nimble-save-runs__stop"
						type="button"
						disabled={!mayStop}
						data-tooltip={mayStop ? null : localize('NIMBLE.chat.saveRepeats.onlyUserStops')}
						onclick={() => card.update?.(stopSaveRunChanges(node.id, row.key))}
					>
						{stopText}
					</button>
				{:else if row.stoppedText}
					<span class="nimble-save-runs__stopped">{row.stoppedText}</span>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

<style lang="scss">
	.nimble-save-runs {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		margin: 0 0 0.5rem;
		padding: 0;
		list-style: none;

		&__row {
			display: flex;
			align-items: center;
			gap: 0.375rem;
			min-width: 0;
			padding: 0.125rem 0.25rem;
			border: 1px solid var(--nimble-card-border-color);
			border-radius: 4px;
		}

		&__img {
			flex: 0 0 auto;
			width: 1.25rem;
			height: 1.25rem;
			border: 0;
			border-radius: 3px;
			object-fit: cover;
		}

		&__name {
			flex: 1 1 auto;
			min-width: 0;
			overflow: hidden;
			font-size: var(--nimble-sm-text);
			white-space: nowrap;
			pointer-events: all;
			text-overflow: ellipsis;
		}

		&__results {
			display: inline-flex;
			flex: 0 0 auto;
			gap: 0.125rem;
		}

		&__chip {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			width: 1.125rem;
			height: 1.125rem;
			font-size: 0.625rem;
			color: var(--nimble-dark-text-color);
			pointer-events: all;
			background: var(--nimble-movement-chip-background-color);
			border-radius: 3px;

			&[data-outcome='pass'] {
				color: var(--nimble-movement-chip-done-color);
				background: var(--nimble-movement-chip-done-background-color);
			}

			&[data-outcome='fail'] {
				color: var(--nimble-movement-chip-short-color);
				background: var(--nimble-movement-chip-short-background-color);
			}
		}

		&__stop {
			flex: 0 0 auto;
			width: auto;
			padding-inline: 0.375rem;
			font-size: var(--nimble-xs-text);
			white-space: nowrap;
		}

		&__stopped {
			flex: 0 1 auto;
			font-size: var(--nimble-xs-text);
			color: var(--nimble-medium-text-color);
		}
	}
</style>
