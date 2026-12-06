<script lang="ts">
	import type { InlineUseBodyProps } from '#types/components/InlineUseBody.d.ts';

	import { setContext, untrack } from 'svelte';
	import { cardUser } from '#utils/chat/applyEffectFromCard.ts';
	import { type LookToken, lookOnCard } from '#utils/chat/cardLook.ts';
	import {
		type Clickers,
		clickersOf,
		foundryClickers,
		isViewersStep,
	} from '#utils/chat/inlineUseClickers.ts';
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
	import { chipName } from './chipName.ts';
	import { othersShown } from './eventsFoldState.ts';
	import {
		chipNode,
		inlineUseGroups,
		splitByViewer,
		type UseChip,
		type UsePart,
	} from './inlineUseGroups.ts';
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
	const user = $derived(
		cardUser(card as never) as { img?: string; name?: string; isOwner?: boolean } | null,
	);
	const userName = $derived(
		!game.user?.isGM && user?.isOwner ? localize(`${W}.you`) : (user?.name ?? localize(`${W}.you`)),
	);

	const viewer = { id: game.user?.id, isGM: game.user?.isGM === true };
	const clickersOfChip = (chip: UseChip): Clickers =>
		clickersOf(chipNode(chip), card, foundryClickers);
	const split = $derived(
		splitByViewer(groups, (chip) => isViewersStep(clickersOfChip(chip), viewer)),
	);
	const areaMine = $derived(
		isViewersStep(
			foundryClickers.usePlayers(card).length > 0
				? { gm: false, userIds: foundryClickers.usePlayers(card) }
				: { gm: true, userIds: [] },
			viewer,
		),
	);
	const theirChips = $derived([...split.theirs.targets, ...split.theirs.self]);
	const mineCount = $derived(split.mine.targets.length + split.mine.self.length);
	const others = $derived.by(() => {
		const clickers = theirChips.map(clickersOfChip);
		const gm = clickers.some((each) => each.gm);
		const users = [...new Set(clickers.flatMap((each) => each.userIds))]
			.map((id) => game.users?.get(id))
			.filter((each) => !!each);
		const names = [...(gm ? [localize(`${W}.gm`)] : []), ...users.map((each) => each.name)];
		const first = users[0] ?? (gm ? game.users?.activeGM : null);
		const color = (first?.color as { css?: string } | undefined)?.css ?? String(first?.color ?? '');
		return { names: names.join(', '), color };
	});
	const useId = untrack(() => use.id ?? '');
	const othersOpen = $derived(othersShown.get(useId) ?? false);
	const othersId = $props.id();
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

{#snippet part(part: UsePart, withArea: boolean)}
	{#if part.targets.length > 0 || withArea}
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
				{#if withArea}<TemplateSection messageDocument={use} name={itemName} />{/if}
				{@render chips(part.targets)}
			</div>
		</div>
	{/if}

	{#if part.self.length > 0}
		<div class="nimble-inline-use__group" role="group" aria-label={userName}>
			<span class="nimble-inline-use__who">
				<span class="nimble-inline-use__faces">
					<img src={user?.img || 'icons/svg/mystery-man.svg'} alt="" />
				</span>
				<span class="nimble-inline-use__names" data-tooltip={user?.name}>{userName}</span>
			</span>
			<div class="nimble-inline-use__chips">
				{@render chips(part.self)}
			</div>
		</div>
	{/if}
{/snippet}

<div class="nimble-inline-use" role="group" aria-label={label}>
	{#each groups.notes as note (note.id)}
		<p class="nimble-inline-use__note">{note.text}</p>
	{/each}

	{#if theirChips.length === 0}
		{@render part(split.mine, isAoE)}
	{:else}
		{#if mineCount > 0 || (isAoE && areaMine)}
			<p class="nimble-inline-use__for">{localize(`${W}.forYou`)}</p>
			{@render part(split.mine, isAoE && areaMine)}
		{/if}
		<button
			class="nimble-inline-use__others"
			type="button"
			aria-expanded={othersOpen}
			aria-controls={othersOpen ? othersId : undefined}
			aria-label={localize(othersOpen ? `${W}.othersHide` : `${W}.othersShow`, {
				names: others.names,
			})}
			onclick={() => othersShown.set(useId, !othersOpen)}
		>
			<i class="fa-solid fa-chevron-down nimble-inline-use__chevron" aria-hidden="true"></i>
			{#if others.color}
				<span class="nimble-inline-use__dot" style:background={others.color}></span>
			{/if}
			<strong
				>{localize(`${W}.others`, {
					names: others.names,
					count: String(theirChips.length),
				})}</strong
			>
			<span class="nimble-inline-use__names"
				>{theirChips.map((chip) => chipName(chip, card)).join(', ')}</span
			>
		</button>
		{#if othersOpen}
			<div class="nimble-inline-use__part" id={othersId}>
				{@render part(split.theirs, isAoE && !areaMine)}
			</div>
		{/if}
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

		&__part {
			display: flex;
			flex-direction: column;
			gap: 0.375rem;
		}

		&__for {
			margin: 0;
			font-size: var(--nimble-xs-text);
			font-weight: 700;
			letter-spacing: 0.02em;
			text-transform: uppercase;
			color: var(--nimble-medium-text-color);
		}

		// The chips of other users fold behind one line, as the done lines of the Events part do.
		&__others {
			all: unset;
			box-sizing: border-box;
			display: flex;
			align-items: center;
			gap: 0.375rem;
			width: 100%;
			min-height: 1.5rem;
			padding-top: 0.25rem;
			border-top: 1px solid var(--nimble-card-border-color);
			font-size: var(--nimble-xs-text);
			color: var(--nimble-medium-text-color);
			cursor: pointer;

			strong {
				flex: none;
				color: var(--nimble-card-text-color);
				font-weight: 700;
			}

			&:focus-visible {
				outline: 2px solid var(--nimble-card-text-color);
				outline-offset: 1px;
			}
		}

		&__chevron {
			flex: none;
			font-size: 0.625rem;
			transition: transform 180ms cubic-bezier(0.16, 1, 0.3, 1);

			[aria-expanded='false'] > & {
				transform: rotate(-90deg);
			}

			@media (prefers-reduced-motion: reduce) {
				transition: none;
			}
		}

		&__dot {
			flex: none;
			width: 0.5rem;
			height: 0.5rem;
			border-radius: 50%;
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
