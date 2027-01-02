<script>
	import localize from '#utils/localize.js';
	import prepareRollTooltip from '../dataPreparationHelpers/rollTooltips/prepareRollTooltip.js';
	import RollSummary from './components/RollSummary.svelte';
	import { SYSTEM_ID } from '#system';
	import { halfRangeTag } from '#utils/damage/weaponAttack.js';
	import ActivationCard from './ActivationCard.svelte';
	import { cardMeta } from './cardMeta.ts';

	function getAttackTypeLabel(attackType, distance) {
		if (!attackType) return null;

		const key = attackType === 'reach' ? 'NIMBLE.npcSheet.reach' : 'NIMBLE.npcSheet.range';
		return game.i18n.format(key, { distance });
	}

	const { messageDocument } = $props();

	let {
		activation,
		name,
		description: text,
		featureType,
		attackType,
		attackDistance,
	} = $derived(messageDocument.reactive.system);

	const check = $derived(messageDocument.reactive.flags?.[SYSTEM_ID]?.offerCheck);
	const checkRoll = $derived(check?.hasRoll ? messageDocument.reactive.rolls.at(-1) : null);
	const skill = $derived(check ? CONFIG.NIMBLE.skills[check.skill] : '');
	const result = $derived.by(() => {
		if (!check?.result) return null;
		const label =
			check.dc == null
				? localize(`NIMBLE.chat.checkResult.${check.result}`)
				: localize(
						check.result === 'succeeded'
							? 'NIMBLE.companions.offerSuccess'
							: 'NIMBLE.companions.offerFailure',
						{ dc: String(check.dc) },
					);
		return { result: check.result, label };
	});
	let subheading = $derived(check ? null : cardMeta(messageDocument.reactive));
	let itemUuid = $derived(messageDocument.reactive.flags?.[SYSTEM_ID]?.itemUuid ?? null);
	let attackTypeLabel = $derived(
		halfRangeTag(activation) || getAttackTypeLabel(attackType, attackDistance),
	);
</script>

<ActivationCard
	{messageDocument}
	heading={name}
	headingUuid={itemUuid}
	{subheading}
	showsSteps={featureType === 'feature' || featureType === 'monsterFeature'}
>
	{#snippet tags()}
		{#if check}
			<section class="nimble-card-section">
				<RollSummary
					label={localize('NIMBLE.companions.checkBy', { skill, actor: check.actor })}
					total={check.total}
					checkResult={result}
					tooltip={checkRoll
						? prepareRollTooltip(check.actorType, check.permissions, checkRoll)
						: null}
				/>
				{#if check.instruction}<p>{check.instruction}</p>{/if}
				{#if check.summonerLevel != null}
					<small
						>{localize('NIMBLE.companions.offerDamage', {
							level: String(check.summonerLevel),
							skill,
							total: String(check.total),
						})}</small
					>
				{/if}
			</section>
		{/if}
		{#if attackTypeLabel}
			<section class="nimble-card-section nimble-card-section--attack-type">
				<span class="nimble-attack-type-tag">{attackTypeLabel}</span>
			</section>
		{/if}
	{/snippet}

	{#snippet description()}
		{#if text}
			<section class="nimble-card-section nimble-card-section--description">
				{@html text}
			</section>
		{/if}
	{/snippet}
</ActivationCard>

<style lang="scss">
	.nimble-card-section--attack-type {
		display: flex;
		gap: 0.25rem;
	}

	.nimble-attack-type-tag {
		font-size: 0.75rem;
		font-weight: 500;
		padding: 0.125rem 0.5rem;
		background: hsl(41, 18%, 54%, 15%);
		border-radius: 3px;
		color: var(--nimble-medium-text-color);
	}
</style>
