<script>
	import { getContext, onMount } from 'svelte';
	import localize from '#utils/localize.js';
	import { askedByOf, saveFromCardOptions } from '#utils/rolls/saveFromCard.ts';
	import StepChip from './StepChip.svelte';
	import { inStepChips } from './stepChips.ts';
	import { resolveSaveNodeDC } from '#utils/rolls/saveNodeDC.ts';
	import { getRelevantNodes } from '../../dataPreparationHelpers/effectTree/getRelevantNodes.js';
	import ApplyDamageButton from './ApplyDamageButton.svelte';
	import SaveRunRows from './SaveRunRows.svelte';

	/**
	 * Save-gated damage keeps a control of its own. The card-level one applies
	 * every packet at once, which needs the outcome to be settled, and a save is
	 * only settled per target once that target rolls.
	 */
	function damagePacket(childNode) {
		const roll = childNode.roll;
		if (!roll?.class) return null;

		const outcome = childNode.type === 'damageOutcome' ? childNode.outcome : 'fullDamage';
		const total = Math.ceil(Number(roll.total ?? 0) * (outcome === 'halfDamage' ? 0.5 : 1));

		return {
			total,
			options: {
				damageType: childNode.damageType,
				ignoreArmor: childNode.ignoreArmor,
				outcome,
				roll,
				isCritical: typeof roll.isCritical === 'boolean' ? roll.isCritical : undefined,
			},
		};
	}

	// Get getNodeComponent from context to avoid circular dependency
	// (getNodeComponent imports this component, so we can't import it directly)
	const getNodeComponent = getContext('getNodeComponent');

	const { saves } = CONFIG.NIMBLE;

	function getSavingThrowLabel(saveType) {
		switch (saveType) {
			case 'strength':
				return saves.strengthSave;
			case 'dexterity':
				return saves.dexteritySave;
			case 'intelligence':
				return saves.intelligenceSave;
			case 'will':
				return saves.willSave;
			default:
				return saves.save;
		}
	}

	const saveKey = () => node.saveType ?? node.savingThrowType;

	/** The roll options of a save from this step, by the creature of `tokenUuid`. */
	function saveOptions(tokenUuid) {
		const itemUser = messageDocument?.speaker
			? ChatMessage.getSpeakerActor(messageDocument.speaker)
			: null;
		const fromCard = messageDocument
			? saveFromCardOptions(messageDocument, node.id, tokenUuid)
			: { rollTags: ['save:from'] };
		const cardFlags = {
			...(itemUser?.uuid ? { causedBy: itemUser.uuid } : {}),
			...fromCard.cardFlags,
		};
		return {
			dc: resolveSaveNodeDC(node.saveDC, itemUser),
			...(node.rollMode ? { rollModeModifier: node.rollMode } : {}),
			rollTags: fromCard.rollTags,
			...(Object.keys(cardFlags).length ? { cardFlags } : {}),
		};
	}

	async function rollSavingThrowForSelectedTokens() {
		const selectedTokens = canvas.tokens.controlled;

		if (!selectedTokens.length) {
			foundry.ui.notifications.warn('No tokens are selected');
			return;
		}

		for (const token of selectedTokens) {
			const actor = token.document?.actor;

			if (!actor) continue;

			actor.rollSavingThrowToChat(saveKey(), saveOptions(token.document?.uuid));
		}
	}

	function rollSaveOfRow(row) {
		row.actor?.rollSavingThrowToChat?.(saveKey(), saveOptions(row.tokenUuid));
	}

	let { node } = $props();

	const effects = getContext('effects');
	const messageDocument = getContext('messageDocument');

	const chips = inStepChips();
	const W = 'NIMBLE.chat.events.inlineUse';
	const BRANCHES = [
		['failedSave', `${W}.failed`],
		['passedSave', `${W}.saved`],
	];
	const saveText = $derived.by(() => {
		const itemUser = messageDocument?.speaker
			? ChatMessage.getSpeakerActor(messageDocument.speaker)
			: null;
		const dc = resolveSaveNodeDC(node.saveDC, itemUser);
		const save = getSavingThrowLabel(saveKey());
		return dc ? localize(`${W}.save`, { save, dc: String(dc) }) : save;
	});

	// The save cards are other messages, so a new or changed one renders the results again.
	let messagesChanged = $state(0);
	onMount(() => {
		if (!chips) return;
		const bump = () => (messagesChanged += 1);
		const hooks = ['createChatMessage', 'updateChatMessage', 'deleteChatMessage'].map((hook) => [
			hook,
			Hooks.on(hook, bump),
		]);
		return () => {
			for (const [hook, id] of hooks) Hooks.off(hook, id);
		};
	});
	const results = $derived.by(() => {
		void messagesChanged;
		if (!chips || !messageDocument || node.repeat) return [];
		return (game.messages?.contents ?? []).flatMap((card) => {
			const asked = askedByOf(card);
			if (asked?.cardId !== messageDocument.id || asked.nodeId !== node.id) return [];
			const system = card.system ?? {};
			const actor = system.actorUuid ? fromUuidSync(system.actorUuid, { strict: false }) : null;
			const result = system.reportedSaveResult;
			return [
				{
					id: card.id,
					name: system.actorName ?? actor?.name ?? '',
					img: actor?.img ?? null,
					failed: result === 'failed',
					known: result === 'failed' || result === 'succeeded',
				},
			];
		});
	});

	function damageText(childNode) {
		const type = CONFIG.NIMBLE.damageTypes[childNode.damageType] ?? '';
		return type || localize('NIMBLE.chat.applyDamage');
	}
</script>

{#snippet chipBranches()}
	{#each BRANCHES as [context, labelKey]}
		{@const children = getRelevantNodes([node], [context], { fullTree: effects })
			.flat()
			.filter((childNode) => childNode.type !== 'savingThrow')}
		{#if children.length}
			<span class="nimble-save-chips__branch">{localize(labelKey)}:</span>
			{#each children as childNode (childNode.id)}
				{#if childNode.type === 'damage' || childNode.type === 'damageOutcome'}
					{@const packet = damagePacket(childNode)}
					{#if packet}
						<StepChip
							value={packet.total}
							text={damageText(childNode)}
							label={localize(`${W}.chip`, {
								action: localize('NIMBLE.chat.applyDamage'),
								name: `${packet.total} ${damageText(childNode)}`,
							})}
							disabled={!game.user?.isGM}
							onclick={() => messageDocument?.applyDamage(packet.total, packet.options)}
						/>
					{/if}
				{:else}
					{@const Component = getNodeComponent(childNode.type)}
					<Component node={childNode} />
				{/if}
			{/each}
		{/if}
	{/each}
{/snippet}

{#if chips}
	<StepChip
		icon="fa-solid fa-dice-d20"
		text={saveText}
		label={localize(`${W}.chip`, {
			action: localize('NIMBLE.prompts.rollSavingThrow'),
			name: saveText,
		})}
		onclick={rollSavingThrowForSelectedTokens}
	/>
	{#each results as result (result.id)}
		<span
			class="nimble-save-chips__result"
			class:nimble-save-chips__result--failed={result.failed}
			data-tooltip={result.known
				? `${result.name}: ${localize(result.failed ? `${W}.failed` : `${W}.saved`)}`
				: result.name}
		>
			{#if result.img}<img src={result.img} alt="" />{/if}
			<span>{result.name}</span>
			{#if result.known}
				<i class="fa-solid {result.failed ? 'fa-xmark' : 'fa-check'}" aria-hidden="true"></i>
				<span class="nimble-save-chips__sr"
					>{localize(result.failed ? `${W}.failed` : `${W}.saved`)}</span
				>
			{/if}
		</span>
	{/each}
	{#if node.repeat && messageDocument}
		<div class="nimble-save-chips__runs">
			<SaveRunRows {node} card={messageDocument} rollSave={rollSaveOfRow} />
		</div>
	{/if}
	{@render chipBranches()}
{:else}
	<header class="nimble-section-header">
		<h4 class="nimble-heading" data-heading-variant="section">
			{getSavingThrowLabel(node.saveType ?? node.savingThrowType)}
		</h4>

		<button
			class="nimble-button"
			type="button"
			aria-label={localize('NIMBLE.prompts.rollSavingThrow')}
			data-button-variant="icon"
			data-tooltip="NIMBLE.prompts.rollSavingThrow"
			onclick={rollSavingThrowForSelectedTokens}
		>
			<i class="fa-solid fa-dice-d20"></i>
		</button>
	</header>

	{#if node.repeat && messageDocument}
		<SaveRunRows {node} card={messageDocument} rollSave={rollSaveOfRow} />
	{/if}

	{#each [['failedSave', 'On Failed Save:'], ['passedSave', 'On Successful Save:']] as [context, label]}
		{@const relevantNodes = getRelevantNodes([node], [context], { fullTree: effects }).filter(
			(nodeGroup) => nodeGroup.some((node) => node.type !== 'savingThrow'),
		)}

		{#if relevantNodes.some((nodeGroup) => nodeGroup.length)}
			<section class="nimble-effect-context">
				<header class="nimble-section-header">
					<h5 class="nimble-heading" data-heading-variant="field">
						{label}
					</h5>
				</header>

				{#each relevantNodes as nodeGroup}
					{#if nodeGroup.length}
						<section class="nimble-effect-group">
							{#each nodeGroup as childNode}
								{#if childNode.type !== 'savingThrow'}
									{@const Component = getNodeComponent(childNode.type)}
									{@const packet =
										game.user?.isGM &&
										(childNode.type === 'damage' || childNode.type === 'damageOutcome')
											? damagePacket(childNode)
											: null}

									<section class="nimble-effect">
										<Component node={childNode} />

										{#if packet}
											<ApplyDamageButton {packet} />
										{/if}
									</section>
								{/if}
							{/each}
						</section>
					{/if}
				{/each}
			</section>
		{/if}
	{/each}
{/if}

<style lang="scss">
	.nimble-save-chips__result {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		height: 1.625rem;
		padding: 0 0.4rem 0 0.2rem;
		font-size: var(--nimble-xs-text);
		font-weight: 600;
		color: var(--nimble-roll-success-color, #4a8a3a);

		img {
			width: 1.125rem;
			height: 1.125rem;
			border: 0;
			border-radius: 50%;
		}

		span:first-of-type {
			color: var(--nimble-dark-text-color);
		}

		&--failed {
			color: var(--nimble-roll-failure-color, #a33);
		}
	}

	.nimble-save-chips__branch {
		align-self: center;
		font-size: var(--nimble-xs-text);
		font-weight: 700;
		color: var(--nimble-medium-text-color);
	}

	.nimble-save-chips__sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	.nimble-save-chips__runs {
		flex: 1 0 100%;
	}

	.nimble-section-header {
		--nimble-header-margin-block-end: 0.5rem;
	}

	.nimble-effect {
		--nimble-hint-block-end-margin: 0;

		padding-block: 0.5rem 0;

		&:first-of-type {
			padding-top: 0;
		}
	}

	.nimble-effect-group {
		&:not(:last-of-type) {
			padding-bottom: 0.5rem;
		}
	}

	.nimble-effect-context {
		&:not(:last-of-type) {
			margin-bottom: 0.5rem;
			padding-bottom: 0.5rem;
			border-bottom: 1px dotted var(--nimble-card-border-color);
		}
	}

	[data-heading-variant='field'] {
		--nimble-heading-color: var(--nimble-medium-text-color);
	}
</style>
