<script>
	import { getRollModeSummary } from '../dataPreparationHelpers/getRollModeSummary.js';
	import prepareRollTooltip from '../dataPreparationHelpers/rollTooltips/prepareRollTooltip.js';
	import { lookOnCard } from '#utils/chat/cardLook.ts';
	import localize from '../../utils/localize.js';
	import calculateHeaderTextColor from '../dataPreparationHelpers/calculateHeaderTextColor.js';

	import CardEvents from './components/CardEvents.svelte';
	import CardHeader from './components/CardHeader.svelte';
	import ResultChangeLines from './components/ResultChangeLines.svelte';
	import RollSummary from './components/RollSummary.svelte';

	const { messageDocument } = $props();

	const { skills } = CONFIG.NIMBLE;

	const system = $derived(messageDocument.reactive.system);
	const rolls = $derived(messageDocument.reactive.rolls);
	const headerBackgroundColor = $derived(messageDocument.reactive.author.color);
	const headerTextColor = $derived(calculateHeaderTextColor(headerBackgroundColor));

	const actorType = $derived(system.actorType);
	const permissions = $derived(system.permissions);
	const rollMode = $derived(system.rollMode);
	const skillKey = $derived(system.skillKey);
	const dc = $derived(system.dc);
	const isSuccess = $derived(system.isSuccess);
	const optionTitle = $derived(system.optionTitle);
	const resultMessage = $derived(system.resultMessage);
	const target = $derived(system.target);
	const targetName = $derived(system.targetName);
	const countsAsNat20Feature = $derived(system.countsAsNat20Feature ?? null);

	// The same line the skill check card shows for this change.
	const causeLines = $derived.by(() => {
		if (!countsAsNat20Feature) return [];
		const verb = localize('NIMBLE.chat.incomingReactions.resultChange.countsAsNat20');
		const feature = countsAsNat20Feature;
		return [
			{
				id: 'countsAsNat20',
				verb,
				withFeature: [
					localize('NIMBLE.chat.incomingReactions.changeThisRoll.withFeature', { feature }),
				],
				sentence: localize('NIMBLE.chat.incomingReactions.changeThisRoll.sentence', {
					verb,
					feature,
				}),
				detail: null,
				retired: false,
				canRemove: false,
				note: null,
			},
		];
	});
	const noneHeld = { has: () => false, hold: () => {}, release: () => {} };

	const label = $derived(
		localize('NIMBLE.ui.heroicActions.assess.checkVsDC', {
			skill: skills[skillKey],
			dc: String(dc),
		}),
	);
	const resultLabel = $derived(
		localize(
			isSuccess
				? 'NIMBLE.ui.heroicActions.assess.success'
				: 'NIMBLE.ui.heroicActions.assess.failure',
		),
	);
	const hintClass = $derived(isSuccess ? 'nimble-hint--success' : 'nimble-hint--warning');
	const hintIcon = $derived(
		isSuccess ? 'fa-solid fa-circle-check' : 'fa-solid fa-circle-exclamation',
	);

	async function getTargetToken(targetUuid) {
		if (!targetUuid) return null;
		return fromUuid(targetUuid);
	}
</script>

<CardHeader {messageDocument} />

<article
	class="nimble-chat-card__body"
	style="--nimble-user-background-color: {headerBackgroundColor}; --nimble-user-text-color: {headerTextColor};"
	data-card-type="check"
>
	<header class="nimble-chat-card__body-header">
		<i class="fa-solid fa-magnifying-glass"></i>
		<span>{optionTitle}</span>
	</header>

	{#if target}
		<div class="assess-action-card__target">
			{#await getTargetToken(target) then tokenDoc}
				{#if tokenDoc}
					<img
						class="assess-action-card__target-img"
						src={lookOnCard(messageDocument.reactive, tokenDoc).img || 'icons/svg/mystery-man.svg'}
						alt={targetName}
					/>
				{/if}
			{:catch}
				<!-- Token lookup failed, show fallback image -->
				<img
					class="assess-action-card__target-img"
					src="icons/svg/mystery-man.svg"
					alt={targetName}
				/>
			{/await}
			<span class="assess-action-card__target-label"
				>{localize('NIMBLE.ui.heroicActions.targetLabel')}</span
			>
			<span class="assess-action-card__target-name">{targetName}</span>
			{#if system.primaryDieChange}
				<span class="assess-action-card__chip">
					<i class="fa-solid fa-arrow-up"></i>
					{localize('NIMBLE.chat.primaryDieBonus.tag', { value: `+${system.primaryDieChange}` })}
				</span>
			{/if}
		</div>
	{/if}

	<div class="assess-action-card__content">
		{#each rolls as roll}
			<RollSummary
				{label}
				subheading={getRollModeSummary(rollMode)}
				tooltip={prepareRollTooltip(actorType, permissions, roll)}
				total={roll.total}
			/>
		{/each}

		<ResultChangeLines lines={causeLines} held={noneHeld} onremove={async () => {}} />

		<small class="nimble-hint {hintClass}">
			<i class="nimble-hint__icon {hintIcon}"></i>
			{resultLabel}
		</small>

		<div class="assess-action-card__message">
			{@html resultMessage}
		</div>
	</div>

	<CardEvents {messageDocument} />
</article>

<style lang="scss">
	.assess-action-card__target {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.375rem 0.5rem;
		background: var(--nimble-box-background-color);
		border-bottom: 1px solid var(--nimble-card-border-color);
	}

	.assess-action-card__target-img {
		width: 1.5rem;
		height: 1.5rem;
		border-radius: 3px;
		object-fit: cover;
		border: 1px solid var(--nimble-card-border-color);
	}

	.assess-action-card__target-label {
		font-size: var(--nimble-xs-text);
		font-weight: 500;
		color: var(--nimble-medium-text-color);
	}

	.assess-action-card__target-name {
		font-size: var(--nimble-sm-text);
		font-weight: 600;
		color: var(--nimble-dark-text-color);
	}

	.assess-action-card__chip {
		margin-inline-start: auto;
		font-size: var(--nimble-xs-text);
		font-weight: 600;
		white-space: nowrap;
		color: var(--nimble-dark-text-color);
	}

	.assess-action-card__content {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.5rem;
	}

	.assess-action-card__message {
		font-size: var(--nimble-sm-text);
		color: var(--nimble-dark-text-color);
		line-height: 1.5;

		:global(p) {
			margin: 0;
		}
	}

	.nimble-hint {
		margin-block-end: 0;
	}
</style>
