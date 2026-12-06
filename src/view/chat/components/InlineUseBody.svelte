<script lang="ts">
	import type { InlineUseBodyProps } from '#types/components/InlineUseBody.d.ts';

	import { setContext, untrack } from 'svelte';
	import { cardUser } from '#utils/chat/applyEffectFromCard.ts';
	import { type LookToken, lookOnCard } from '#utils/chat/cardLook.ts';
	import { useItemName } from '#utils/chat/inlineUseState.js';
	import localize from '#utils/localize.js';
	import { getNodeComponent } from '../../dataPreparationHelpers/effectTree/getNodeComponent.js';
	import ActionDeltaSummaryNode from './ActionDeltaSummaryNode.svelte';
	import ChaosButton from './ChaosButton.svelte';
	import ChargeConsumptionNode from './ChargeConsumptionNode.svelte';
	import ConcentrationNode from './ConcentrationNode.svelte';
	import DamageChip from './DamageChip.svelte';
	import DefendReactions from './DefendReactions.svelte';
	import GrantedActionOffers from './GrantedActionOffers.svelte';
	import IncomingReactionPrompts from './IncomingReactionPrompts.svelte';
	import TemplateSection from './TemplateSection.svelte';
	import { cardPrimaryRoll } from './attackOutcomeTags.ts';
	import { inlineUseGroups } from './inlineUseGroups.ts';
	import { setStepChips } from './stepChips.ts';
	import { setTargetsSectionShown } from '../targetsSection.ts';

	let { use, label }: InlineUseBodyProps = $props();

	const W = 'NIMBLE.chat.events.inlineUse';
	const system = untrack(() => use.system as { featureType?: string });
	const itemName = untrack(() => useItemName(use.system));
	const isFeature = untrack(() => use.type === 'feature');
	const showsSteps =
		!isFeature || system.featureType === 'feature' || system.featureType === 'monsterFeature';
	const groups = untrack(() =>
		showsSteps ? inlineUseGroups(use.effectNodes ?? []) : { targets: [], self: [], notes: [] },
	);
	const hasDamage = groups.targets.some((chip) => chip.kind === 'damage');

	const card = $derived(use.reactive);
	const canAim = $derived(!!game.user?.isGM || card.author?.id === game.user?.id);
	const targets = $derived(
		((card.system as { targets?: string[] }).targets ?? []).flatMap((uuid) => {
			const token = fromUuidSync(uuid as never, { strict: false }) as LookToken | null;
			return token ? [{ uuid, ...lookOnCard(card, token) }] : [];
		}),
	);
	const user = $derived(cardUser(card as never) as { img?: string; name?: string } | null);
	const isAoE = $derived(
		!!(card.system as { activation?: { acquireTargetsFromTemplate?: boolean } }).activation
			?.acquireTargetsFromTemplate,
	);

	const upcast = $derived(
		(
			use.reactive.system as {
				upcast?: { isUpcast?: boolean; manaSpent?: number; choiceLabel?: string };
			}
		).upcast,
	);
	const upcastText = $derived.by(() => {
		if (!upcast?.isUpcast) return null;
		const level = String(upcast.manaSpent ?? 0);
		return upcast.choiceLabel
			? localize(`${W}.upcastWith`, { level, choice: upcast.choiceLabel })
			: localize(`${W}.upcast`, { level });
	});

	setContext(
		'messageDocument',
		untrack(() => use),
	);
	setContext('getNodeComponent', getNodeComponent);
	setStepChips();
	setTargetsSectionShown(false);
</script>

{#snippet chips(list: typeof groups.targets)}
	{#each list as chip (chip.kind === 'damage' ? chip.nodes[0]?.id : chip.node.id)}
		{#if chip.kind === 'damage'}
			<DamageChip nodes={chip.nodes} />
		{:else}
			{@const Component = getNodeComponent(chip.node.type)}
			{#if Component}<Component node={chip.node as never} />{/if}
		{/if}
	{/each}
{/snippet}

<div class="nimble-inline-use" role="group" aria-label={label}>
	{#each groups.notes as note (note.id)}
		<p class="nimble-inline-use__note">{note.text}</p>
	{/each}

	{#if groups.targets.length > 0 || isAoE}
		{@const names = targets.map((target) => target.actorName).join(', ')}
		<div
			class="nimble-inline-use__group"
			role="group"
			aria-label={names || localize('NIMBLE.chatTargets.targets')}
		>
			<span class="nimble-inline-use__who">
				{#if targets.length > 0}
					<span class="nimble-inline-use__faces">
						{#each targets.slice(0, 3) as target (target.uuid)}
							<img src={target.img || 'icons/svg/mystery-man.svg'} alt="" />
						{/each}
					</span>
					<span class="nimble-inline-use__names" data-tooltip={names}>{names}</span>
				{:else}
					<i class="fa-solid fa-crosshairs nimble-inline-use__no-face" aria-hidden="true"></i>
					<span class="nimble-inline-use__names"
						>{localize('NIMBLE.chatTargets.noTargetsSelected')}</span
					>
				{/if}
				{#if canAim}
					<button
						class="nimble-inline-use__aim"
						type="button"
						aria-label={localize('NIMBLE.chatTargets.addTargetedTokensAsTargets')}
						data-tooltip={localize('NIMBLE.chatTargets.addTargetedTokensAsTargets')}
						onclick={() => use.addTargetedTokensAsTargets()}
					>
						<i class="fa-solid fa-crosshairs" aria-hidden="true"></i>
					</button>
				{/if}
			</span>
			<div class="nimble-inline-use__chips">
				<TemplateSection messageDocument={use} name={itemName} />
				{@render chips(groups.targets)}
			</div>
		</div>
	{/if}

	{#if groups.self.length > 0}
		<div
			class="nimble-inline-use__group"
			role="group"
			aria-label={user?.name ?? localize(`${W}.you`)}
		>
			<span class="nimble-inline-use__who">
				<span class="nimble-inline-use__faces">
					<img src={user?.img || 'icons/svg/mystery-man.svg'} alt="" />
				</span>
				<span class="nimble-inline-use__names" data-tooltip={user?.name}
					>{localize(`${W}.you`)}</span
				>
			</span>
			<div class="nimble-inline-use__chips">
				{@render chips(groups.self)}
			</div>
		</div>
	{/if}

	{#if !showsSteps}
		<TemplateSection messageDocument={use} name={itemName} />
	{/if}

	{#if hasDamage}
		<DefendReactions />
	{/if}

	<GrantedActionOffers />

	{#if use.type !== 'object' && !cardPrimaryRoll(use.reactive.system as never)}
		<ChaosButton />
	{/if}
	<IncomingReactionPrompts place="options" />

	<ChargeConsumptionNode />

	<ActionDeltaSummaryNode />

	<ConcentrationNode />

	{#if upcastText}
		<p class="nimble-inline-use__upcast">
			<i class="fa-solid fa-arrow-up-right-dots" aria-hidden="true"></i>
			{upcastText}
		</p>
	{/if}
</div>

<style lang="scss">
	// The steps of the use as chips, grouped under the creatures they go to.
	.nimble-inline-use {
		--nimble-card-section-padding: 0.125rem 0;

		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		margin-inline-start: 2rem;
		padding-block: 0.125rem 0.25rem;
		font-size: var(--nimble-sm-text);

		:global(.nimble-card-section) {
			margin: 0;
			border: 0;
		}

		&__group {
			display: flex;
			flex-direction: column;
			gap: 0.25rem;
		}

		&__who {
			display: flex;
			align-items: center;
			gap: 0.375rem;
			min-width: 0;
			font-size: var(--nimble-xs-text);
			font-weight: 700;
			color: var(--nimble-medium-text-color);
		}

		&__faces {
			display: inline-flex;
			flex: none;

			img {
				width: 1.375rem;
				height: 1.375rem;
				border: 0;
				border-radius: 50%;
				background: var(--nimble-card-status-icon-plate);
				object-fit: cover;
			}

			img + img {
				margin-inline-start: -0.5rem;
				outline: 2px solid var(--nimble-card-background-color, transparent);
			}
		}

		&__no-face {
			width: 1.375rem;
			text-align: center;
		}

		&__names {
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		&__aim {
			all: unset;
			box-sizing: border-box;
			display: inline-grid;
			flex: none;
			place-items: center;
			width: 1.25rem;
			height: 1.25rem;
			border-radius: 3px;
			font-size: 0.7rem;
			color: var(--nimble-medium-text-color);
			cursor: pointer;

			&:hover {
				color: var(--nimble-dark-text-color);
				background: var(--nimble-ui-hover, hsla(41, 18%, 54%, 0.18));
			}

			&:focus-visible {
				outline: 2px solid var(--nimble-ui-focus, var(--color-warm-2, #c9a24a));
			}
		}

		// The chips start under the name, not under the faces.
		&__chips {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 0.25rem;
			min-width: 0;
			padding-inline-start: calc(1.375rem + 0.375rem);
		}

		&__note {
			margin: 0;
			font-size: var(--nimble-xs-text);
			font-style: italic;
			color: var(--nimble-medium-text-color);
		}

		&__upcast {
			display: flex;
			align-items: center;
			gap: 0.4375rem;
			margin: 0;
			color: var(--nimble-chat-upcast-color);
			font-size: var(--nimble-xs-text);
			font-weight: 600;
		}
	}
</style>
