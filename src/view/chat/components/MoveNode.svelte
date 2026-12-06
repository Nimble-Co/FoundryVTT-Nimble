<script lang="ts">
	import type { NimbleChatMessage } from '#documents/chatMessage.ts';
	import type { MoveNodeProps } from '#types/components/MoveNode.d.ts';

	import { getContext, untrack } from 'svelte';
	import { applyEffectSource, type EffectCard } from '#utils/chat/applyEffectFromCard.ts';
	import { type LookToken, lookOnCard } from '#utils/chat/cardLook.ts';
	import { docLink } from '#utils/documents/docLink.ts';
	import localize from '#utils/localize.ts';
	import LinkedText from '../../components/LinkedText.svelte';
	import { isMovementOffersAutomationEnabled } from '../../../settings/automationSettings.js';
	import { isTargetsSectionShown } from '../targetsSection.ts';
	import MovementStatusChip from './MovementStatusChip.svelte';
	import StepChip from './StepChip.svelte';
	import { chipWords, inStepChips } from './stepChips.ts';
	import { moveGiver, moveNodeText } from './moveNodeText.ts';

	let { node, card, allRows = false }: MoveNodeProps = $props();

	const contextCard = getContext<NimbleChatMessage | undefined>('messageDocument');
	// Not reactive: Foundry mounts a new card on each message update.
	const messageDocument = untrack(() => card) ?? contextCard;

	// Not reactive: Foundry mounts a new card on each message update.
	const tracking = isMovementOffersAutomationEnabled();
	const targetsShown = !untrack(() => allRows) && isTargetsSectionShown();
	const targetUuids = new Set(
		((messageDocument?.system ?? {}) as { targets?: string[] }).targets ?? [],
	);

	const text = $derived(moveNodeText(messageDocument, node, { tracking }));
	const giver = $derived(moveGiver(messageDocument, node));
	const giverSource = $derived(
		giver ? applyEffectSource(messageDocument as unknown as EffectCard, giver) : null,
	);
	// A creature with a TARGETS row shows its chip there instead. TARGETS drops a
	// token it cannot find, so that creature keeps its row here.
	const rowOffers = $derived(
		text.offers.filter(
			(offer) =>
				!targetsShown ||
				!targetUuids.has(offer.tokenUuid) ||
				!fromUuidSync(offer.tokenUuid, { strict: false }),
		),
	);
	const damageLines = $derived(
		text.offers.flatMap((offer) => {
			const line = text.obstacleDamage(offer);
			return line ? [{ id: offer.id, line }] : [];
		}),
	);

	const chips = inStepChips();
	const SETTLED = new Set(['taken', 'partial', 'short', 'unused', 'lapsed']);
	const chipSpaces = $derived.by(() => {
		const spaces = new Set(text.offers.map((offer) => offer.spaces));
		if (spaces.size === 1) return [...spaces][0];
		const flat = Number(node.distance);
		return spaces.size === 0 && node.distance?.trim() && Number.isFinite(flat) ? flat : null;
	});
	const chipText = $derived(
		localize(
			`NIMBLE.chat.events.inlineUse.${node.kind === 'forced' ? 'moveForced' : 'move'}${chipSpaces === null ? 'Bare' : ''}`,
			{ spaces: String(chipSpaces ?? '') },
		),
	);
	const chipDone = $derived(
		text.offers.length > 0 && text.offers.every((offer) => SETTLED.has(text.chip(offer).status)),
	);
	const chipLabel = $derived(
		chipWords([
			`${text.kindLabel}: ${text.summary}`,
			...text.offers.map((offer) => `${offer.name}: ${text.chip(offer).tooltip}`),
			node.recipient === 'savers' ? localize('NIMBLE.chat.movementOffers.forEachFailer') : '',
		]),
	);

	function tokenImage(uuid: string): string {
		const token = fromUuidSync(uuid, { strict: false }) as
			| (LookToken & { actor: { img?: string | null } | null })
			| null;
		const img = token && lookOnCard(messageDocument, token).img;
		return img || token?.actor?.img || 'icons/svg/mystery-man.svg';
	}
</script>

{#if chips}
	<StepChip icon="fa-solid fa-person-running" text={chipText} label={chipLabel} done={chipDone} />
	{#each damageLines as { id, line } (id)}
		<p class="nimble-move-node__damage nimble-move-node__damage--chips">{line}</p>
	{/each}
{:else}
	<div class="nimble-move-node">
		<p class="nimble-move-node__line">
			<i
				class="fa-solid fa-person-running"
				role="img"
				aria-label={text.kindLabel}
				data-tooltip={text.kindLabel}
			></i>
			<span>{text.summary}</span>
		</p>

		{#if node.recipient === 'savers'}
			<p class="nimble-move-node__hint">{localize('NIMBLE.chat.movementOffers.forEachFailer')}</p>
		{:else if text.offers.length === 0 && giver}
			<p class="nimble-move-node__hint">
				{#if giverSource?.name}
					<LinkedText
						key="NIMBLE.chat.movementOffers.withEffect"
						data={{ name: docLink(giverSource.name, giverSource.uuid) }}
					/>
				{:else}
					{localize('NIMBLE.chat.movementOffers.withItsEffect')}
				{/if}
			</p>
		{:else if text.offers.length === 0}
			<p class="nimble-move-node__hint">{localize('NIMBLE.chat.movementOffers.noRecipient')}</p>
		{/if}

		{#if rowOffers.length > 0}
			<ul class="nimble-move-node__rows">
				{#each rowOffers as offer (offer.id)}
					<li class="nimble-move-node__row">
						<img class="nimble-move-node__img" src={tokenImage(offer.tokenUuid)} alt="" />
						<span class="nimble-move-node__name" data-tooltip={offer.name}>{offer.name}</span>
						<MovementStatusChip chip={text.chip(offer)} />
					</li>
				{/each}
			</ul>
		{/if}

		{#each damageLines as { id, line } (id)}
			<p class="nimble-move-node__damage">{line}</p>
		{/each}
	</div>
{/if}

<style lang="scss">
	.nimble-move-node__damage--chips {
		flex: 1 0 100%;
		margin: 0;
		font-size: var(--nimble-xs-text);
	}

	.nimble-move-node {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;

		&__line {
			display: flex;
			align-items: baseline;
			gap: 0.375rem;
			margin: 0;
			font-size: var(--nimble-sm-text);
			font-weight: 600;
			line-height: 1.3;
			overflow-wrap: anywhere;

			i {
				flex: 0 0 auto;
			}

			span {
				min-width: 0;
			}
		}

		&__hint,
		&__damage {
			margin: 0;
			font-size: var(--nimble-sm-text);
			line-height: 1.3;
		}

		&__hint {
			color: var(--nimble-medium-text-color);
		}

		&__damage {
			color: var(--nimble-dark-text-color);
		}

		&__rows {
			display: flex;
			flex-direction: column;
			gap: 0.25rem;
			margin: 0;
			padding: 0;
			list-style: none;
		}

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
	}
</style>
