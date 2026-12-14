<script lang="ts">
	import type { CardEvent } from '#types/cardEvent.d.ts';
	import type { CardEventsProps } from '#types/components/CardEvents.d.ts';

	import InlineUseBody from './InlineUseBody.svelte';
	import MoveNode from './MoveNode.svelte';
	import LinkedText from '../../components/LinkedText.svelte';
	import { cardEventParts, cardEventText } from '#utils/chat/cardEvents.js';
	import { splitByWaiting } from '#utils/chat/eventsFold.js';
	import { currentViewer, eventsForViewer, inlineUseActor } from '#utils/chat/eventsForViewer.js';
	import { useParts } from '#utils/chat/inlineUseClickers.js';
	import { inlineUseWaits } from '#utils/chat/inlineUseState.js';
	import { cardOf } from '#utils/chat/inlineUses.js';
	import localize from '#utils/localize.js';
	import { createCardEventsState } from './CardEvents.svelte.ts';
	import { eventsFold } from './eventsFoldState.ts';
	import { type InlineUseLine, inlineUseLine } from './inlineUseLine.ts';

	let { messageDocument, labelled = true }: CardEventsProps = $props();

	const headingId = $props.id();
	const strip = createCardEventsState(() => messageDocument);
	const shown = $derived(eventsForViewer(strip.events, currentViewer(), inlineUseActor));
	const split = $derived(
		splitByWaiting(shown, (useId) => {
			const use = cardOf<{ reactive: object }>(useId);
			return use ? inlineUseWaits(use.reactive as never, useParts(use.reactive)) : false;
		}),
	);
	const fold = eventsFold(() => messageDocument.id ?? '');
	const linesId = `${headingId}-lines`;
	const doneId = `${headingId}-done`;

	/** A short name of a line, for the list of done lines. */
	function lineName(event: CardEvent): string {
		const inline = inlineUseLine(event);
		if (inline) return inline.name;
		const action = event.action;
		if (action?.kind === 'freeUse' && action.items[0]) return action.items[0].name;
		if (action?.kind === 'undoEnd')
			return localize('NIMBLE.chat.events.ended', { name: action.row.name });
		return cardEventText(event.text);
	}
	const {
		isBusy,
		isBack,
		canUndo,
		undo,
		canRollSave,
		rollSave,
		canRule,
		rule,
		canChoose,
		choose,
		canActOnDamage,
		actOnDamage,
		canActOnStack,
		actOnStack,
		canEnd,
		end,
		canEmpty,
		empty,
		canSettleCrit,
		settleCrit,
		canActOnZero,
		actOnZero,
		canUseFree,
		freeUseBlocked,
		useFree,
		backStatus,
	} = strip;

	interface LineButton {
		label: string;
		icon?: string;
		text: string;
		onclick: () => unknown;
	}
</script>

{#snippet lineAction(eventId: string, button: LineButton)}
	<button
		class="nimble-card-events__action"
		type="button"
		aria-label={button.label}
		aria-busy={isBusy(eventId)}
		aria-disabled={isBusy(eventId)}
		onclick={button.onclick}
	>
		{#if button.icon}<i class="fa-solid {button.icon}" aria-hidden="true"></i>{/if}
		{button.text}
	</button>
{/snippet}

{#snippet plate(event: CardEvent)}
	<span class="nimble-card-events__plate" aria-hidden="true">
		{#if event.img}
			<img src={event.img} alt="" />
		{:else}
			<i class={event.icon}></i>
		{/if}
	</span>
{/snippet}

{#snippet useLine(event: CardEvent, inline: InlineUseLine)}
	{@const stepsId = `${headingId}-${event.id}`}
	{@const sub = inline.summary ?? event.cause}
	{@const reaction = event.action?.kind === 'freeUse' && event.action.free.spendsAction === true}
	<li class="nimble-card-events__line nimble-card-events__line--use" data-event-kind={event.kind}>
		<button
			class="nimble-card-events__use-head"
			type="button"
			aria-expanded={inline.open}
			aria-controls={inline.open ? stepsId : undefined}
			aria-label={localize(
				inline.open
					? 'NIMBLE.chat.events.inlineUse.hideLabel'
					: 'NIMBLE.chat.events.inlineUse.showLabel',
				{ item: inline.name },
			)}
			onclick={inline.toggle}
		>
			{@render plate(event)}
			<span class="nimble-card-events__text">
				<strong
					><span class="nimble-card-events__use-name">{inline.name}</span><span
						class="nimble-card-events__free"
						>{localize(
							reaction
								? 'NIMBLE.chat.events.inlineUse.reaction'
								: 'NIMBLE.chat.events.inlineUse.free',
						)}</span
					></strong
				>
				{#if sub}
					<small class="nimble-card-events__cause"><LinkedText parts={cardEventParts(sub)} /></small
					>
				{/if}
			</span>
			{#if inline.mine > 0}
				<span class="nimble-card-events__left nimble-card-events__left--mine">
					{localize('NIMBLE.chat.events.inlineUse.forYouCount', { count: String(inline.mine) })}
				</span>
			{:else if inline.left > 0}
				<span class="nimble-card-events__left">
					{localize('NIMBLE.chat.events.left', { count: String(inline.left) })}
				</span>
			{:else}
				<i class="fa-solid fa-check nimble-card-events__done-mark" aria-hidden="true"></i>
			{/if}
			<i class="fa-solid fa-chevron-down nimble-card-events__chevron" aria-hidden="true"></i>
		</button>
		{#if inline.open}
			<div class="nimble-card-events__use" id={stepsId}>
				<InlineUseBody
					use={inline.use}
					label={localize('NIMBLE.chat.events.inlineUse.steps', { item: inline.name })}
				/>
			</div>
		{/if}
	</li>
{/snippet}

{#snippet lineItem(event: CardEvent)}
	{@const inline = inlineUseLine(event)}
	{#if inline}
		{@render useLine(event, inline)}
	{:else}
		<li class="nimble-card-events__line" data-event-kind={event.kind}>
			{@render plate(event)}

			<span class="nimble-card-events__text">
				<strong><LinkedText parts={cardEventParts(event.text)} /></strong>
				{#if event.cause}
					<small class="nimble-card-events__cause"
						><LinkedText parts={cardEventParts(event.cause)} /></small
					>
				{/if}
			</span>

			{#if event.action?.kind === 'undoEnd'}
				{@const row = event.action.row}
				{#if isBack(row)}
					<span
						class="nimble-card-events__back"
						role="status"
						tabindex="-1"
						{@attach backStatus(event.id)}
					>
						<i class="fa-solid fa-check" aria-hidden="true"></i>
						{localize('NIMBLE.chat.events.backOn', { name: row.holderName })}
					</span>
				{:else if canUndo(row)}
					{@render lineAction(event.id, {
						label: localize('NIMBLE.chat.events.undoLabel', {
							effect: row.name,
							name: row.holderName,
						}),
						icon: 'fa-rotate-left',
						text: localize('NIMBLE.chat.events.undo'),
						onclick: () => undo(event, row),
					})}
				{/if}
			{/if}

			{#if event.action?.kind === 'saveRequest'}
				{@const request = event.action}
				{@const save = localize(`NIMBLE.effectSheet.escape.saves.${request.save}`)}
				{#if request.state === 'kept'}
					<span class="nimble-card-events__back" role="status">
						<i class="fa-solid fa-check" aria-hidden="true"></i>
						{localize('NIMBLE.chat.saveRequest.keptBadge')}
					</span>
				{:else if canRollSave(request)}
					{@render lineAction(event.id, {
						label: localize('NIMBLE.chat.saveRequest.rollLabel', {
							save,
							name: request.holderName,
						}),
						icon: 'fa-dice-d20',
						text: localize('NIMBLE.chat.saveRequest.roll'),
						onclick: () => rollSave(event),
					})}
				{:else}
					<span class="nimble-card-events__back">
						<i class="fa-solid fa-hourglass-half" aria-hidden="true"></i>
						{localize('NIMBLE.chat.events.waitingFor', { name: request.holderName })}
					</span>
				{/if}
			{/if}

			{#if event.action?.kind === 'escapeRuling' && event.action.state === 'waiting'}
				{@const ruling = event.action}
				{#if canRule(ruling)}
					{@render lineAction(event.id, {
						label: localize('NIMBLE.escape.chat.escapesLabel', {
							name: ruling.holderName,
							effect: ruling.effectName,
						}),
						icon: 'fa-person-running',
						text: localize('NIMBLE.escape.chat.escapes'),
						onclick: () => rule(event),
					})}
				{/if}
			{/if}

			{#if event.action?.kind === 'tempHpChoice' && event.action.state === 'waiting'}
				{@const choice = event.action}
				{#if canChoose(choice)}
					<span class="nimble-card-events__choice">
						{@render lineAction(event.id, {
							label: localize('NIMBLE.chat.tempHpChoice.keepLabel', {
								name: choice.holderName,
								amount: String(choice.had),
							}),
							text: localize('NIMBLE.chat.tempHpChoice.keep', { amount: String(choice.had) }),
							onclick: () => choose(event, false),
						})}
						{@render lineAction(event.id, {
							label: localize('NIMBLE.chat.tempHpChoice.takeLabel', {
								name: choice.holderName,
								amount: String(choice.amount),
							}),
							text: localize('NIMBLE.chat.tempHpChoice.take', {
								amount: String(choice.amount),
							}),
							onclick: () => choose(event, true),
						})}
					</span>
				{:else}
					<span class="nimble-card-events__back">
						<i class="fa-solid fa-hourglass-half" aria-hidden="true"></i>
						{localize('NIMBLE.chat.events.waitingFor', { name: choice.holderName })}
					</span>
				{/if}
			{/if}

			{#if event.action?.kind === 'turnDamage'}
				{@const damage = event.action}
				{#if damage.state === 'undone'}
					<span class="nimble-card-events__back" role="status">
						<i class="fa-solid fa-rotate-left" aria-hidden="true"></i>
						{localize('NIMBLE.chat.turnDamage.undone')}
					</span>
				{:else if canActOnDamage(damage)}
					{@render lineAction(event.id, {
						label: localize(
							damage.state === 'waiting'
								? 'NIMBLE.chat.turnDamage.takeLabel'
								: 'NIMBLE.chat.turnDamage.undoLabel',
							{ name: damage.holderName },
						),
						icon: damage.state === 'waiting' ? 'fa-heart-crack' : 'fa-rotate-left',
						text: localize(
							damage.state === 'waiting'
								? 'NIMBLE.chat.turnDamage.take'
								: 'NIMBLE.chat.events.undo',
						),
						onclick: () => actOnDamage(event),
					})}
				{/if}
			{/if}

			{#if event.action?.kind === 'stackGain'}
				{@const stack = event.action}
				{@const names = { effect: stack.gainedName, name: stack.holderName }}
				{#if stack.state === 'undone'}
					<span class="nimble-card-events__back" role="status">
						<i class="fa-solid fa-rotate-left" aria-hidden="true"></i>
						{localize('NIMBLE.chat.stackGain.undone')}
					</span>
				{:else if canActOnStack(stack)}
					{@render lineAction(event.id, {
						label: localize(
							stack.state === 'waiting'
								? 'NIMBLE.chat.stackGain.applyLabel'
								: 'NIMBLE.chat.stackGain.undoLabel',
							names,
						),
						icon: stack.state === 'waiting' ? 'fa-wand-magic-sparkles' : 'fa-rotate-left',
						text:
							stack.state === 'waiting'
								? localize('NIMBLE.chat.stackGain.apply', { effect: stack.gainedName })
								: localize('NIMBLE.chat.events.undo'),
						onclick: () => actOnStack(event),
					})}
				{/if}
			{/if}

			{#if event.action?.kind === 'waitingEnd' && event.action.state === 'waiting'}
				{@const waiting = event.action}
				{#if canEnd(waiting)}
					{@render lineAction(event.id, {
						label: localize('NIMBLE.lastsUntil.chat.endLabel', {
							effect: waiting.effectName,
							name: waiting.holderName,
						}),
						icon: 'fa-hourglass-end',
						text: localize('NIMBLE.lastsUntil.chat.end'),
						onclick: () => end(event),
					})}
				{/if}
			{/if}

			{#if event.action?.kind === 'emptyPool' && event.action.state === 'waiting'}
				{@const pool = event.action}
				{#if canEmpty(pool)}
					{@render lineAction(event.id, {
						label: localize('NIMBLE.chat.emptyPool.emptyLabel', {
							pool: pool.poolLabel,
							name: pool.holderName,
						}),
						icon: 'fa-dice',
						text: localize('NIMBLE.chat.emptyPool.empty'),
						onclick: () => empty(event),
					})}
				{/if}
			{/if}

			{#if event.action?.kind === 'freeUse'}
				{@const use = event.action}
				{#if use.state === 'used'}
					<span class="nimble-card-events__back" role="status">
						<i class="fa-solid fa-check" aria-hidden="true"></i>
						{localize('NIMBLE.chat.freeUse.used')}
					</span>
				{:else if use.state === 'waiting' && canUseFree(use)}
					{@const blocked = freeUseBlocked(use)}
					{#if blocked}
						<span class="nimble-card-events__back nimble-card-events__back--row" role="status">
							<i class="fa-solid fa-ban" aria-hidden="true"></i>
							{blocked}
						</span>
					{:else}
						{@render lineAction(event.id, {
							label: localize('NIMBLE.chat.freeUse.useLabel', {
								name: use.holderName,
								text: cardEventText(event.text),
							}),
							icon: 'fa-forward',
							text: localize('NIMBLE.chat.freeUse.use'),
							onclick: () => useFree(event),
						})}
					{/if}
				{/if}
			{/if}

			{#if event.action?.kind === 'critDiceSave' && event.action.state === 'waiting'}
				{#if canSettleCrit(event.action)}
					{@render lineAction(event.id, {
						label: cardEventText(event.text),
						icon: 'fa-dice-d20',
						text: localize('NIMBLE.chat.critDiceSave.apply'),
						onclick: () => settleCrit(event),
					})}
				{/if}
			{/if}

			{#if event.action?.kind === 'zeroHp'}
				{@const zero = event.action}
				{#if zero.state === 'undone'}
					<span class="nimble-card-events__back" role="status">
						<i class="fa-solid fa-rotate-left" aria-hidden="true"></i>
						{localize('NIMBLE.chat.zeroHpAtEnd.undone')}
					</span>
				{:else if canActOnZero(zero)}
					{@render lineAction(event.id, {
						label: localize(
							zero.state === 'waiting'
								? 'NIMBLE.chat.zeroHpAtEnd.dropLabel'
								: 'NIMBLE.chat.zeroHpAtEnd.undoLabel',
							{ name: zero.holderName, effect: zero.effectName },
						),
						icon: zero.state === 'waiting' ? 'fa-heart-crack' : 'fa-rotate-left',
						text: localize(
							zero.state === 'waiting' ? 'NIMBLE.chat.zeroHpAtEnd.drop' : 'NIMBLE.chat.events.undo',
						),
						onclick: () => actOnZero(event),
					})}
				{/if}
			{/if}

			{#if event.action?.kind === 'movementOffer'}
				<div class="nimble-card-events__move">
					<MoveNode node={event.action.node} card={messageDocument} allRows />
				</div>
			{/if}
		</li>
	{/if}
{/snippet}

{#if shown.length > 0}
	<section
		class="nimble-card-section nimble-card-events"
		class:nimble-card-events--labelled={labelled}
		aria-labelledby={labelled ? headingId : undefined}
		aria-label={labelled ? undefined : localize('NIMBLE.chat.events.label')}
	>
		{#if labelled}
			<header class="nimble-section-header">
				<h3 class="nimble-heading" data-heading-variant="section">
					<button
						class="nimble-card-events__toggle"
						type="button"
						aria-expanded={fold.open}
						aria-controls={fold.open ? linesId : undefined}
						onclick={() => fold.toggle()}
					>
						<span id={headingId}>{localize('NIMBLE.chat.events.label')}</span>
						<small class="nimble-card-events__count">{shown.length}</small>
						{#if !fold.open}
							<span class="nimble-card-events__strip">
								{#each shown as event (event.id)}
									{@render plate(event)}
								{/each}
							</span>
						{/if}
						{#if split.waiting.length > 0}
							<span class="nimble-card-events__left">
								{localize('NIMBLE.chat.events.left', { count: String(split.waiting.length) })}
							</span>
						{/if}
						<i class="fa-solid fa-chevron-down nimble-card-events__chevron" aria-hidden="true"></i>
					</button>
				</h3>
			</header>
		{/if}

		{#if !labelled || fold.open}
			<div class="nimble-card-events__body" id={linesId}>
				{#if split.waiting.length > 0}
					<ul class="nimble-card-events__lines">
						{#each split.waiting as event (event.id)}
							{@render lineItem(event)}
						{/each}
					</ul>
				{/if}
				{#if split.done.length > 0}
					<button
						class="nimble-card-events__more"
						type="button"
						aria-expanded={fold.doneOpen}
						aria-controls={fold.doneOpen ? doneId : undefined}
						onclick={() => fold.toggleDone()}
					>
						<i class="fa-solid fa-chevron-down nimble-card-events__chevron" aria-hidden="true"></i>
						<strong
							>{localize('NIMBLE.chat.events.done', { count: String(split.done.length) })}</strong
						>
						<span class="nimble-card-events__names">{split.done.map(lineName).join(', ')}</span>
					</button>
					{#if fold.doneOpen}
						<ul class="nimble-card-events__lines" id={doneId}>
							{#each split.done as event (event.id)}
								{@render lineItem(event)}
							{/each}
						</ul>
					{/if}
				{/if}
			</div>
		{/if}
	</section>
{/if}

<style lang="scss">
	.nimble-card-events {
		--nimble-header-margin-block-end: 0.125rem;

		// The sections before the strip draw their own border; other parts do not.
		&--labelled:first-of-type:not(:first-child) {
			border-top: 1px solid var(--nimble-card-border-color);
		}

		// The heading is the button that folds the whole part.
		&__toggle {
			all: unset;
			box-sizing: border-box;
			display: flex;
			align-items: center;
			gap: 0.375rem;
			width: 100%;
			min-height: 1.5rem;
			border-radius: 3px;
			font: inherit;
			color: inherit;
			text-transform: inherit;
			letter-spacing: inherit;
			cursor: pointer;

			&:focus-visible {
				outline: 2px solid var(--nimble-card-text-color);
				outline-offset: 1px;
			}
		}

		&__count {
			font-size: var(--nimble-xs-text);
			font-weight: 600;
			color: var(--nimble-medium-text-color);
		}

		&__strip {
			display: flex;
			flex: 1 1 0;
			gap: 0.125rem;
			min-width: 0;
			overflow: hidden;

			.nimble-card-events__plate {
				flex: none;
				width: 1.125rem;
				height: 1.125rem;

				img {
					width: 1.125rem;
					height: 1.125rem;
				}
			}
		}

		&__left {
			margin-inline-start: auto;
			padding: 0 0.4rem;
			border-radius: 999px;
			background: color-mix(in srgb, var(--nimble-card-border-color) 35%, transparent);
			color: var(--nimble-card-text-color);
			font-size: var(--nimble-xs-text);
			font-weight: 700;
			line-height: 1.125rem;
			text-transform: none;
			letter-spacing: normal;
			white-space: nowrap;
		}

		&__left--mine {
			box-shadow: inset 0 0 0 1px currentColor;
		}

		&__chevron {
			flex: none;
			margin-inline-start: auto;
			font-size: 0.625rem;
			color: var(--nimble-medium-text-color);
			transition: transform 180ms cubic-bezier(0.16, 1, 0.3, 1);

			[aria-expanded='false'] > & {
				transform: rotate(-90deg);
			}

			.nimble-card-events__left + & {
				margin-inline-start: 0;
			}

			@media (prefers-reduced-motion: reduce) {
				transition: none;
			}
		}

		// The lines that wait for nothing fold behind one line that names them.
		&__more {
			all: unset;
			box-sizing: border-box;
			display: flex;
			align-items: center;
			gap: 0.375rem;
			width: 100%;
			min-height: 1.5rem;
			padding-block: 0.125rem;
			color: var(--nimble-medium-text-color);
			font-size: var(--nimble-xs-text);
			cursor: pointer;

			.nimble-card-events__lines + & {
				border-top: 1px solid var(--nimble-card-border-color);
			}

			strong {
				flex: none;
				color: var(--nimble-card-text-color);
				font-weight: 700;
			}

			.nimble-card-events__chevron {
				margin-inline-start: 0;
			}

			&:focus-visible {
				outline: 2px solid var(--nimble-card-text-color);
				outline-offset: 1px;
			}
		}

		&__names {
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		&__more + &__lines {
			border-top: 1px solid var(--nimble-card-border-color);
		}

		&__lines {
			display: flex;
			flex-direction: column;
			margin: 0;
			padding: 0;
			list-style: none;
		}

		&__line {
			display: grid;
			grid-template-columns: auto 1fr auto;
			align-items: center;
			gap: 0.4375rem;
			padding-block: 0.25rem;

			& + & {
				border-top: 1px solid var(--nimble-card-border-color);
			}
		}

		&__plate {
			display: grid;
			place-items: center;
			width: 1.375rem;
			height: 1.375rem;
			overflow: hidden;
			border-radius: 3px;
			background: var(--nimble-card-status-icon-plate);
			color: var(--nimble-card-status-icon-color);
			font-size: 0.625rem;

			img {
				width: 1.25rem;
				height: 1.25rem;
				border: 0;
			}
		}

		&__text {
			display: flex;
			flex-direction: column;
			gap: 0.0625rem;
			min-width: 0;
			line-height: 1.25;
			color: var(--nimble-card-text-color);
			font-size: var(--nimble-sm-text);
		}

		&__cause {
			display: block;
			font-size: var(--nimble-xs-text);
			opacity: 0.8;

			&::first-letter {
				text-transform: uppercase;
			}
		}

		&__action {
			display: inline-flex;
			flex: none;
			align-items: center;
			gap: 0.3125rem;
			width: auto;
			min-height: 1.5rem;
			padding: 0 0.5625rem;
			border: 1px solid var(--nimble-card-border-color);
			border-radius: 4px;
			background: transparent;
			color: var(--nimble-card-text-color);
			font-size: var(--nimble-xs-text);
			font-weight: 600;
			white-space: nowrap;
			cursor: pointer;

			i {
				font-size: 0.625rem;
			}

			&[aria-disabled='true'] {
				cursor: progress;
			}

			&:focus-visible {
				outline: 2px solid var(--nimble-card-text-color);
				outline-offset: 1px;
			}
		}

		&__move,
		&__use {
			grid-column: 1 / -1;
		}

		// The head of a use is one button that folds its chips.
		&__line--use {
			display: flex;
			flex-direction: column;
			align-items: stretch;
			gap: 0.25rem;
		}

		&__use-head {
			all: unset;
			box-sizing: border-box;
			display: grid;
			grid-template-columns: auto minmax(0, 1fr) auto auto;
			align-items: center;
			gap: 0.4375rem;
			width: 100%;
			border-radius: 4px;
			cursor: pointer;

			&:hover {
				background: var(--nimble-ui-hover, hsla(41, 18%, 54%, 0.12));
			}

			&:focus-visible {
				outline: 2px solid var(--nimble-card-text-color);
				outline-offset: 1px;
			}

			strong {
				display: flex;
				align-items: baseline;
				min-width: 0;
			}

			.nimble-card-events__cause {
				overflow: hidden;
				text-overflow: ellipsis;
				white-space: nowrap;
			}

			.nimble-card-events__left,
			.nimble-card-events__chevron {
				margin-inline-start: 0;
			}
		}

		&__use-name {
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		&__free {
			flex: none;
			margin-inline-start: 0.3rem;
			padding: 0 0.3rem;
			border-radius: 3px;
			background: color-mix(in srgb, var(--nimble-card-border-color) 35%, transparent);
			color: var(--nimble-medium-text-color);
			font-size: 0.625rem;
			font-weight: 700;
			letter-spacing: 0.02em;
			text-transform: uppercase;
		}

		&__done-mark {
			color: var(--nimble-roll-success-color);
			font-size: var(--nimble-xs-text);
		}

		&__choice {
			display: inline-flex;
			gap: 0.25rem;
		}

		&__back {
			display: inline-flex;
			align-items: center;
			gap: 0.3125rem;
			font-size: var(--nimble-xs-text);
			font-weight: 600;
			color: var(--nimble-card-text-color);

			&:focus-visible {
				outline: 2px solid var(--nimble-card-text-color);
				outline-offset: 1px;
			}

			&--row {
				grid-column: 2 / -1;
				justify-self: start;
			}
		}
	}
</style>
