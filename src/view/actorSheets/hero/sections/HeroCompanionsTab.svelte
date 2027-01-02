<!--
@component
The Companions list of the Features tab: what the hero's features can summon, the party's
companions, and its own pets and sidekicks. Each row opens the creature's sheet, puts its token on
the scene or takes it off, and unlinks it without touching the world actor.
-->
<script lang="ts">
	import UseMeter from '#view/components/UseMeter.svelte';
	import type { HeroCompanionsTabProps } from '#types/components/actorSheets/HeroCompanionsTab.d.ts';
	import FeaturesSubTabs from './FeaturesSubTabs.svelte';
	import HeroRow from './HeroRow.svelte';

	let { view, ui, perform }: HeroCompanionsTabProps = $props();
</script>

<FeaturesSubTabs {ui} />

<div class="bar">
	<button
		type="button"
		class="nimble-u-reset-button create"
		onclick={() => perform(view.create.intent)}
	>
		<i class="fa-solid fa-plus"></i>{view.create.label}
	</button>
	<button
		type="button"
		class="nimble-u-reset-button create"
		onclick={() => perform(view.link.intent)}
	>
		<i class="fa-solid fa-link"></i>{view.link.label}
	</button>
	<p class="hint">{view.linkHint}</p>
</div>

{#if view.empty}
	<p class="empty">{view.empty}</p>
{:else}
	{#each view.groups as group (group.id)}
		<section class="group">
			<h3 class="heading">
				{group.label}<span class="count">{group.rows.length}</span>
			</h3>
			{#if group.note}<p class="note">{group.note}</p>{/if}
			{#each group.rows as row (row.id)}
				{#snippet controls()}
					<div class="actions">
						{#each row.actions as action (action.id)}
							<button
								type="button"
								form=""
								class="nimble-u-reset-button action"
								class:place={action.intent.kind === 'placePendingSummon'}
								onclick={() => perform(action.intent)}
							>
								<i class={action.icon}></i>{action.label}
							</button>
						{/each}
					</div>
				{/snippet}
				{#if row.groupHeader}
					{@const header = row.groupHeader}
					<h4 class="summon-group">
						{header.label} <span class="count">{header.count}</span>
						<button
							type="button"
							form=""
							class="nimble-u-reset-button action"
							onclick={() => perform(header.select.intent)}
						>
							<i class={header.select.icon}></i>{header.select.label}
						</button>
					</h4>
					{#each header.commands as command (command.id)}
						<HeroRow row={command} {ui} {perform} />
					{/each}
				{/if}
				<article class="row" class:pending={group.id === 'pendingSummons'}>
					<header class="face">
						{#snippet tile()}
							{#if row.img}
								<img class="tile" src={row.img} alt="" />
							{:else}
								<span class="tile placeholder"><i class="fa-solid fa-paw"></i></span>
							{/if}
						{/snippet}
						{#if row.editImage}
							{@const edit = row.editImage}
							<button
								type="button"
								class="nimble-u-reset-button image"
								aria-label={edit.label}
								data-tooltip={edit.label}
								onclick={() => perform(edit.intent)}
							>
								{@render tile()}
								<i class="fa-solid fa-camera" aria-hidden="true"></i>
							</button>
						{:else}
							{@render tile()}
						{/if}
						<span class="text">
							<span class="name">
								{row.name}{#if row.count !== null && row.count > 1}<em class="tag"
										>&times;{row.count}</em
									>{/if}
							</span>
							<span class="subtitle">{row.subtitle}</span>
						</span>
						{#if row.usePools?.length}
							<div class="allowance">
								{#each row.usePools as pool}
									<UseMeter uses={pool} label={row.usePools.length > 1 ? pool.identifier : ''} />
								{/each}
							</div>
						{/if}
						{#if row.count !== null}
							{@render controls()}
						{/if}
					</header>
					{#if row.duration}<p class="duration">{row.duration}</p>{/if}
					{#if row.abilities?.length}
						<div class="abilities">
							{#each row.abilities as ability (ability.id)}
								<HeroRow row={ability} {ui} {perform} />
							{/each}
						</div>
					{/if}
					{#if row.facts.length}
						<dl class="facts">
							{#each row.facts as fact (fact.label)}
								<div class:asks-gm={fact.asksGm}>
									<dt>{fact.label}</dt>
									<dd>{fact.value}</dd>
								</div>
							{/each}
						</dl>
					{/if}
					{#if row.count === null && row.actions.length}
						{@render controls()}
					{/if}
				</article>
			{/each}
		</section>
	{/each}
{/if}

<style>
	.bar {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0 0 12px;
	}
	.create {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 28px;
		padding: 0 10px;
		border: 1px dashed var(--nimble-ui-edge);
		border-radius: 4px;
		font: 700 0.75rem/1 var(--nimble-primary-font);
		color: var(--nimble-ui-ink);
	}
	.create:hover,
	.create:focus-visible {
		border-style: solid;
		border-color: var(--nimble-ui-own);
		background: var(--nimble-ui-own-background);
		outline: none;
	}
	.create i {
		font-size: 0.625rem;
	}
	.hint {
		margin: 0 0 0 auto;
		font-size: 0.75rem;
		color: var(--nimble-ui-ink-dim, var(--nimble-ui-ink-muted));
	}
	.group {
		margin: 0 0 14px;
	}
	.heading {
		display: flex;
		align-items: center;
		gap: 7px;
		margin: 0 0 6px;
		font: 700 0.9375rem/1.2 var(--nimble-primary-font);
		color: var(--nimble-ui-ink);
	}
	.heading::after {
		content: '';
		flex: 1;
		height: 1px;
		margin-left: 3px;
		background: var(--nimble-ui-line);
	}
	.heading .count {
		font-size: 0.75rem;
		color: var(--nimble-ui-own);
	}
	.summon-group {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 0 0 4px;
		padding-inline-start: 8px;
		border-inline-start: 2px solid var(--nimble-ui-line);
		font: 700 0.8125rem/1.3 var(--nimble-primary-font);
		color: var(--nimble-ui-ink-muted);

		button {
			margin-left: auto;
		}
	}
	.note {
		margin: 0 0 6px;
		font-size: 0.75rem;
		color: var(--nimble-ui-ink-muted);
	}
	.allowance {
		display: grid;
		gap: 2px;
	}
	@container (max-width: 25rem) {
		.allowance {
			order: 1;
			flex-basis: 100%;
		}
	}
	.duration {
		margin: 6px 0 0;
		font-size: 0.75rem;
		color: var(--nimble-ui-ink-muted);
	}
	.row {
		container-type: inline-size;
		padding: 6px 8px;
		margin: 0 0 4px;
		border: 1px solid var(--nimble-ui-line);
		border-radius: 4px;
	}
	.pending {
		border-color: color-mix(in srgb, var(--nimble-ui-warn) 60%, transparent);
		background: linear-gradient(
			95deg,
			color-mix(in srgb, var(--nimble-ui-warn) 9%, transparent),
			color-mix(in srgb, var(--nimble-ui-warn) 2%, transparent)
		);
		box-shadow: inset 3px 0 var(--nimble-ui-warn);
	}
	.face {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}
	.face .actions {
		margin: 0 0 0 auto;
	}
	.face .action {
		min-height: 26px;
	}
	.abilities {
		margin-top: 6px;
		border-top: 1px solid var(--nimble-ui-line);
	}
	.image {
		display: grid;
		position: relative;
		flex: none;
		border-radius: 4px;
		cursor: pointer;
	}
	.image i {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		background: rgb(0 0 0 / 55%);
		border-radius: inherit;
		color: white;
		opacity: 0;
	}
	.image:hover i,
	.image:focus-visible i {
		opacity: 1;
	}
	.tile {
		width: 28px;
		height: 28px;
		border-radius: 4px;
		object-fit: cover;
		flex: none;
	}
	.placeholder {
		display: grid;
		place-items: center;
		background: var(--nimble-ui-sunk, transparent);
		color: var(--nimble-ui-ink-muted);
	}
	.text {
		display: flex;
		flex: 1 1 7.5rem;
		overflow-wrap: anywhere;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.name {
		font: 700 0.875rem/1.2 var(--nimble-primary-font);
		color: var(--nimble-ui-ink);
	}
	.tag {
		margin-left: 6px;
		font-style: normal;
		font-size: 0.75rem;
		color: var(--nimble-ui-own);
	}
	.subtitle {
		font-size: 0.75rem;
		color: var(--nimble-ui-ink-muted);
	}
	.facts {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
		margin: 6px 0 0;
	}
	.facts div {
		display: flex;
		gap: 4px;
		font-size: 0.75rem;
	}
	.facts dt {
		color: var(--nimble-ui-ink-muted);
	}
	.facts dd {
		margin: 0;
		color: var(--nimble-ui-ink);
	}
	.facts .asks-gm dd {
		color: var(--nimble-ui-warn, var(--nimble-ui-ink-muted));
		font-style: italic;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 6px 0 0;
	}
	.action {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 3px 7px;
		border-radius: 4px;
		box-shadow: inset 0 0 0 1px var(--nimble-ui-line);
		font: 700 0.688rem/1 var(--nimble-primary-font);
		color: var(--nimble-ui-ink);
	}
	.action:hover,
	.action:focus-visible {
		box-shadow: inset 0 0 0 1px var(--nimble-ui-own);
		outline: none;
	}
	.action.place {
		min-height: 28px;
		gap: 6px;
		padding: 3px 10px;
		font-size: 0.75rem;
		color: var(--nimble-ui-tile-ink);
		background: var(--nimble-ui-warn);
		box-shadow:
			0 0 4px color-mix(in srgb, var(--nimble-ui-warn) 30%, transparent),
			0 0 13px color-mix(in srgb, var(--nimble-ui-warn) 46%, transparent);
	}
	.place:hover,
	.place:focus-visible {
		outline: 2px solid var(--nimble-ui-ink);
		outline-offset: 2px;
	}
	.action i {
		font-size: 0.625rem;
	}
	.empty {
		margin: 6px 4px;
		font-size: 0.813rem;
		color: var(--nimble-ui-ink-muted);
	}
</style>
