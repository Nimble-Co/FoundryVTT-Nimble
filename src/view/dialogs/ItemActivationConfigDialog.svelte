<script lang="ts">
	import { untrack } from 'svelte';
	import type { ItemActivationConfigDialogProps } from '#types/components/ItemActivationConfigDialog.d.ts';
	import { getDieFaceIcon } from '#utils/dicePool/dieFaceIcons.js';
	import { userItemName } from '#utils/documents/userItemName.js';
	import localize from '#utils/localize.js';
	import { displayFormula } from '#utils/rolls/displayFormula.ts';
	import { ACTOR_TRANSFORM } from '#utils/actorTransformation/actorTransformControls.js';
	import { SYSTEM_ID } from '#system';
	import { createDiceDivisionState } from './diceDivisionState.svelte.ts';
	import { createItemActivationConfigDialogState } from './itemActivationConfigDialogState.svelte.ts';
	import {
		costDamageLine,
		costHealingLine,
		damagePreviewsWithDice,
		previewRollData,
		spendButtonLabel,
	} from './itemActivationConfigDialogHelpers.ts';
	import AmountStepper from './components/AmountStepper.svelte';
	import HitDiceCostRows from './components/HitDiceCostRows.svelte';
	import DualWieldField from './components/DualWieldField.svelte';
	import ActorTransformCreaturePicks from './components/ActorTransformCreaturePicks.svelte';
	import ActorTransformFeaturePicks from './components/ActorTransformFeaturePicks.svelte';
	import DamageMultiplierField from './components/DamageMultiplierField.svelte';
	import EffectChoiceField from './components/EffectChoiceField.svelte';
	import HeldChangeLines from './components/HeldChangeLines.svelte';
	import KeptAmountField from './components/KeptAmountField.svelte';
	import LessManaField from './components/LessManaField.svelte';
	import MaxDamageField from './components/MaxDamageField.svelte';
	import RollModeField from './components/RollModeField.svelte';
	import RollModifierFields from './components/RollModifierFields.svelte';
	import RollWindow from './components/RollWindow.svelte';
	import SituationalRollModeList from './components/SituationalRollModeList.svelte';

	const { skillCheckDialog, damageTypes } = CONFIG.NIMBLE;

	let {
		actor,
		dialog,
		item,
		rollMode,
		rushedAttack,
		spendsActions,
		attackNote,
		ignoreDisadvantage,
		resourceCosts,
		useOptionGroups,
		attackOrigin,
		sharesOneAttack,
		diceDivision,
		actorTransformQuestions,
		freeOfUses,
		effectChoices,
		confirmedShortfalls,
		preparedEffects,
		lead,
		leadIcon,
		note,
		cancelLabel,
		namesSpend,
	}: ItemActivationConfigDialogProps = $props();

	const state = createItemActivationConfigDialogState({
		actor: () => actor,
		item: () => item,
		initialRollMode: untrack(() => rollMode),
		hideRollsDefault: !!game.settings.get(SYSTEM_ID, 'hideRolls'),
		ignoresDisadvantage: untrack(() => ignoreDisadvantage),
		spendsActions: untrack(() => spendsActions),
		resourceCosts: untrack(() => resourceCosts),
		useOptionGroups: untrack(() => useOptionGroups ?? []),
		attackOrigin: untrack(() => attackOrigin),
		sharesOneAttack: untrack(() => sharesOneAttack),
		actorTransformQuestions: untrack(() => actorTransformQuestions),
		freeOfUses: untrack(() => freeOfUses),
		confirmedShortfalls: untrack(() => confirmedShortfalls),
		preparedEffects: untrack(() => preparedEffects),
		effectChoices: untrack(() => effectChoices),
	});
	const BUTTONS = {
		roll: { label: 'NIMBLE.rollWindow.roll', icon: undefined },
		transform: ACTOR_TRANSFORM,
		use: { label: 'NIMBLE.rollWindow.use', icon: 'fa-solid fa-check' },
	};
	const shownName = $derived(userItemName(item));
	const button = $derived(BUTTONS[state.useButton]);
	const spendLabel = $derived(namesSpend ? spendButtonLabel(state.chosenResourceCosts) : '');
	const division = createDiceDivisionState(untrack(() => diceDivision));
	const keptInUse = $derived(!!state.keptAmount && state.usesKeptAmount);
	const rollsNoDice = $derived(keptInUse || !!state.maxDamageChoice || !state.rollsNow);
	const rollData = $derived(
		(actor as unknown as { getRollData(item?: unknown): Record<string, unknown> }).getRollData(
			item,
		),
	);

	const previewData = $derived(previewRollData(rollData, state.chosenResourceCosts));
	const damageLines = $derived(damagePreviewsWithDice(state.damagePreviews, previewData));
	const spendLine = $derived(
		[
			state.spendLine,
			costHealingLine(item, previewData),
			costDamageLine(item, previewData, state.modifiedFormulas[0]),
		]
			.filter(Boolean)
			.join(' '),
	);

	function onSubmit() {
		if (state.situationalModifiers !== '') {
			const isValid = Roll.validate(state.situationalModifiers);
			if (!isValid) {
				ui.notifications?.warn(localize('NIMBLE.hitDice.invalidAddToRoll'));
				return;
			}
		}
		if (state.primaryDieValue != null) {
			const roll = new Roll(state.damageFormula);
			const terms = roll.terms;
			const firstDieIndex = terms.findIndex((t) => t instanceof foundry.dice.terms.Die);
			const firstDie = terms[firstDieIndex] as { faces?: number } | undefined;
			if (!firstDie?.faces || state.primaryDieValue > firstDie.faces || state.primaryDieValue < 0) {
				ui.notifications?.warn(localize('NIMBLE.hitDice.invalidSetPrimaryDie'));
				return;
			}
		}
		const consumedPoolDice = [...state.selectedDieKeys].map((key) => {
			const [poolId, indexStr] = key.split(':');
			return { poolId, faceIndex: Number(indexStr) };
		});
		dialog.submitActivation({
			// "Damage" conditional-bonus choices are already in the modified formula below.
			rollMode: state.submittedRollMode,
			conditionRollModes: state.conditionRollModes,
			rollFormula: state.modifiedFormulas[0]?.formula || '0',
			situationalModifiers: state.situationalModifiers,
			primaryDieValue: state.primaryDieValue,
			primaryDieModifier: state.primaryDieModifier,
			rollHidden: state.shouldRollBeHidden,
			maxDamage: state.maxDamageChoice,
			...(state.weaponUuid ? { weaponUuid: state.weaponUuid } : {}),
			...(state.keptAmount ? { keptAmount: state.usesKeptAmount } : {}),
			...(state.choosesHeldChanges ? { heldChosen: [...state.chosenHeldChanges] } : {}),
			...(state.damageMultiplier ? { damageMultiplier: state.usesDamageMultiplier } : {}),
			lessMana: state.lessMana,
			freeUse: state.freeUse,
			...(state.dualWield
				? {
						dualWield: {
							otherItemUuid: state.dualWieldOffer?.other?.uuid ?? null,
							extraDieOn: state.dualWieldExtraDieOn,
						},
					}
				: {}),
			...(division.shares ? { diceShares: division.shares } : {}),
			consumedPoolDice,
			consumedChargePools: state.consumedChargePools,
			consumedVariableCharges: state.consumedVariableCharges,
			resourceAmounts: state.resourceAmounts,
			...state.creaturePicks.submitted,
			...state.featurePicks.submitted,
			...(state.useOptions.length > 0 ? { useOptions: state.useOptions } : {}),
			...(state.effectChoice ? { effectChoice: state.effectChoice } : {}),
			// Typed conditional-bonus damage rolls as its own damage effect so the
			// chosen type applies; untyped choices are already folded into rollFormula.
			conditionalDamages: state.conditionalTypedDamages,
		});
	}
</script>

<RollWindow
	title={shownName}
	img={item.img}
	rollLabel={spendLabel || localize(button.label)}
	rollIcon={button.icon}
	rollDisabledReason={state.cannotRollReason || division.cannotRollReason}
	{lead}
	{leadIcon}
	{note}
	{cancelLabel}
	oncancel={() => dialog.close()}
	onroll={onSubmit}
>
	{#if attackNote}<p class="spends">{attackNote}</p>{/if}
	{#if spendLine}<p class="spends">{spendLine}</p>{/if}

	<EffectChoiceField choices={state.effectChoices} bind:picked={state.effectChoice} />

	<ActorTransformCreaturePicks picks={state.creaturePicks} />
	<ActorTransformFeaturePicks picks={state.featurePicks} />

	{#if state.needsWeapon}
		<div class="fld">
			<span class="lb">{localize('NIMBLE.rollWindow.weapon')}</span>
			<select bind:value={state.weaponUuid} aria-label={localize('NIMBLE.rollWindow.weapon')}>
				{#each state.weaponGroups as group (group.label)}
					{#if group.label}
						<optgroup label={group.label}>
							{#each group.weapons as weapon (weapon.uuid)}
								<option value={weapon.uuid}>{weapon.name}</option>
							{/each}
						</optgroup>
					{:else}
						{#each group.weapons as weapon (weapon.uuid)}
							<option value={weapon.uuid}>{weapon.name}</option>
						{/each}
					{/if}
				{/each}
			</select>
			{#if state.rangeLine}<p class="range">{state.rangeLine}</p>{/if}
		</div>
	{/if}

	{#if state.keptAmount}
		<KeptAmountField
			label={state.keptAmount.label}
			amount={state.keptAmount.value}
			bind:checked={state.usesKeptAmount}
		/>
	{/if}

	{#if state.damageMultiplier && !keptInUse}
		<DamageMultiplierField
			label={state.damageMultiplier.label}
			multiplier={state.damageMultiplier.multiplier}
			bind:checked={state.usesDamageMultiplier}
		/>
	{/if}

	{#if state.formulaChoices.length > 0 && !keptInUse}
		{#each state.formulaChoices as offer (offer.key)}
			<label class="check">
				<input
					type="checkbox"
					checked={state.formulaChoiceChecked[offer.key] === true}
					onchange={(event) => state.setFormulaChoice(offer.key, event.currentTarget.checked)}
				/>
				<i class="fa-solid fa-right-left" aria-hidden="true"></i>
				<span
					>{localize('NIMBLE.rollWindow.damageFormulaChoice', {
						label: offer.label,
						to: offer.to,
						from: offer.from,
					})}</span
				>
			</label>
		{/each}
	{/if}

	{#if !rollsNoDice}
		<RollModeField bind:value={state.selectedRollMode} {rushedAttack} />
		<SituationalRollModeList
			options={state.conditionOptions}
			bind:value={state.selectedRollMode}
			bind:applied={state.appliedTicks}
		/>
	{/if}

	{#if !state.usesKeptAmount}<MaxDamageField
			offers={state.maxDamageOffers}
			bind:choice={state.maxDamageChoice}
		/>{/if}
	{#if state.offersLessMana}<LessManaField bind:checked={state.lessMana} />{/if}
	{#if state.offersFreeUse}
		<label class="check">
			<input type="checkbox" bind:checked={state.freeUse} />
			<i class="fa-solid fa-battery-empty" aria-hidden="true"></i>
			<span>{localize('NIMBLE.rollWindow.freeUse')}</span>
		</label>
	{/if}
	{#if state.dualWieldOffer && !rollsNoDice}
		<DualWieldField
			offer={state.dualWieldOffer}
			itemName={shownName}
			rollMode={state.ownRollMode}
			bind:checked={state.dualWield}
			bind:extraDieOn={state.dualWieldExtraDieOn}
		/>
	{/if}

	{#if state.hasConditionalBonuses && !keptInUse}
		<div>
			<div class="nimble-conditional-bonus">
				<h5 class="lb">
					{localize('NIMBLE.activationDialog.conditionalBonus.heading')}
				</h5>

				{#each state.conditionalBonusOptions as option (option.key)}
					{@const choice = state.conditionalChoices[option.key]}
					{@const damageLabel = displayFormula(
						option.damageFormula ?? `${option.damageValue ?? 0}`,
						rollData,
					)}
					{#if option.advantage === 0}
						<label class="check">
							<input
								type="checkbox"
								checked={choice === 'damage'}
								onchange={(event) =>
									state.setConditionalChoice(
										option.key,
										event.currentTarget.checked ? 'damage' : 'none',
									)}
							/>
							<i class="fa-solid fa-plus" aria-hidden="true"></i>
							<span>{state.conditionalBonusTick(option.label, damageLabel)}</span>
						</label>
					{:else}
						<div class="nimble-conditional-bonus__row">
							<span class="nimble-conditional-bonus__label">{option.label}</span>
							<div class="nimble-conditional-bonus__choices">
								{#if option.advantage > 0}
									<button
										type="button"
										class="nimble-conditional-bonus__choice"
										class:nimble-conditional-bonus__choice--selected={choice === 'advantage'}
										aria-pressed={choice === 'advantage'}
										onclick={() => state.setConditionalChoice(option.key, 'advantage')}
									>
										{localize('NIMBLE.activationDialog.conditionalBonus.advantage', {
											count: option.advantage,
										})}
									</button>
								{/if}
								{#if option.damageValue !== null || option.damageFormula !== null}
									<button
										type="button"
										class="nimble-conditional-bonus__choice"
										class:nimble-conditional-bonus__choice--selected={choice === 'damage'}
										aria-pressed={choice === 'damage'}
										onclick={() => state.setConditionalChoice(option.key, 'damage')}
									>
										{localize(
											`NIMBLE.activationDialog.conditionalBonus.${option.doubled ? 'damageDoubled' : 'damage'}`,
											{ value: damageLabel },
										)}
									</button>
								{/if}
								<button
									type="button"
									class="nimble-conditional-bonus__choice"
									class:nimble-conditional-bonus__choice--selected={choice === 'none'}
									aria-pressed={choice === 'none'}
									onclick={() => state.setConditionalChoice(option.key, 'none')}
								>
									{localize('NIMBLE.activationDialog.conditionalBonus.none')}
								</button>
							</div>
						</div>
					{/if}
				{/each}
			</div>
		</div>
	{/if}

	{#if state.choosesHeldChanges}
		<HeldChangeLines lines={state.heldLines} choosing bind:chosen={state.chosenHeldChanges} />
	{:else if !rollsNoDice}
		<HeldChangeLines lines={state.heldLines} />
	{/if}

	{#if !keptInUse && state.rollsNow}
		<RollModifierFields
			bind:situationalModifiers={state.situationalModifiers}
			bind:primaryDieValue={state.primaryDieValue}
			bind:primaryDieModifier={state.primaryDieModifier}
		/>
	{/if}

	{#if state.variableResourceCosts.length > 0}
		<div>
			<div class="nimble-pool-spend">
				<h5 class="lb">{localize('NIMBLE.activationDialog.resourceCost.heading')}</h5>

				{#each state.variableResourceCosts as cost (cost.id)}
					{@const label = localize(`NIMBLE.activationDialog.resourceCost.label.${cost.kind}`)}
					<AmountStepper
						{label}
						value={cost.amount}
						minimum={cost.minimum}
						limit={cost.limit}
						words={{
							decrement: localize('NIMBLE.activationDialog.resourceCost.decrement', { label }),
							increment: localize('NIMBLE.activationDialog.resourceCost.increment', { label }),
							amount: label,
						}}
						onadjust={(delta) => state.adjustResourceAmount(cost.id, delta)}
						onset={(value) => {
							state.setResourceAmount(cost.id, value);
							return state.resourceAmounts[cost.id] ?? cost.minimum;
						}}
					/>
				{/each}
			</div>
		</div>
	{/if}

	<HitDiceCostRows
		costs={state.hitDiceCosts}
		onadjust={state.adjustResourceAmount}
		onset={(key, value) => {
			state.setResourceAmount(key, value);
			return state.resourceAmounts[key] ?? 0;
		}}
	/>

	{#if state.variableChargeSpends.length > 0}
		<div>
			<div class="nimble-pool-spend">
				<h5 class="lb">
					{localize('NIMBLE.activationDialog.spendCharge.heading')}
				</h5>

				{#each state.variableChargeSpends as spend (spend.poolId)}
					<AmountStepper
						label={spend.label}
						value={state.variableSpendCounts[spend.poolId] ?? spend.minimum}
						minimum={spend.minimum}
						limit={spend.limit}
						words={{
							decrement: localize('NIMBLE.activationDialog.spendCharge.decrement', {
								pool: spend.label,
							}),
							increment: localize('NIMBLE.activationDialog.spendCharge.increment', {
								pool: spend.label,
							}),
							amount: localize('NIMBLE.activationDialog.spendCharge.amount', {
								pool: spend.label,
							}),
						}}
						onadjust={(delta) => state.adjustVariableSpend(spend.poolId, delta)}
						onset={(value) => {
							state.setVariableSpend(spend.poolId, value);
							return state.variableSpendCounts[spend.poolId] ?? spend.minimum;
						}}
					/>
				{/each}
			</div>
		</div>
	{/if}

	{#if state.hasSpendablePools}
		<div>
			<div class="nimble-pool-spend">
				<h5 class="lb">
					{localize('NIMBLE.activationDialog.spendPoolDice')}
				</h5>

				{#each state.autoBonusSummaries as summary (summary.id)}
					<div class="nimble-pool-spend__row nimble-pool-spend__row--auto">
						<span class="nimble-pool-spend__label">
							<i class="fa-solid fa-bolt"></i>
							{summary.label}
						</span>
						<div class="nimble-pool-spend__auto">
							<span class="nimble-pool-spend__auto-faces">
								{#each summary.faces as face, i (i)}
									<span class="nimble-pool-spend__auto-face">{face}</span>
								{/each}
							</span>
							<span class="nimble-pool-spend__auto-total">+{summary.total}</span>
						</div>
					</div>
				{/each}

				{#each state.spendablePools as pool (pool.id)}
					<div class="nimble-pool-spend__row">
						<span class="nimble-pool-spend__label">
							<i class="fa-solid {getDieFaceIcon(pool.dieSize)}"></i>
							{pool.label}
						</span>
						<div class="nimble-pool-spend__dice">
							{#each pool.faces as face, faceIndex (faceIndex)}
								<button
									type="button"
									class="nimble-pool-spend__die"
									class:nimble-pool-spend__die--selected={state.isDieSelected(pool.id, faceIndex)}
									aria-pressed={state.isDieSelected(pool.id, faceIndex)}
									onclick={() => state.toggleDie(pool.id, faceIndex)}
								>
									{face}
								</button>
							{/each}
						</div>
					</div>
				{/each}

				{#each state.spendableChargePools as pool (pool.id)}
					{@const selected = state.chargeSpendCounts[pool.id] ?? 0}
					<div class="nimble-pool-spend__row">
						<span class="nimble-pool-spend__label">
							<i class="fa-solid {getDieFaceIcon(pool.dieSize)}"></i>
							{pool.label}
						</span>
						<div class="nimble-pool-spend__stepper">
							<button
								type="button"
								class="nimble-pool-spend__stepper-btn"
								aria-label={localize('NIMBLE.activationDialog.spendCharge.decrement', {
									pool: pool.label,
								})}
								disabled={selected <= 0}
								onclick={() => state.adjustChargeSpend(pool.id, -1)}
							>
								−
							</button>
							<span class="nimble-pool-spend__stepper-value">
								<strong>{selected}</strong>{pool.dieSize}
								<span class="nimble-pool-spend__stepper-available" aria-hidden="true">
									/ {pool.current}
								</span>
							</span>
							<button
								type="button"
								class="nimble-pool-spend__stepper-btn"
								aria-label={localize('NIMBLE.activationDialog.spendCharge.increment', {
									pool: pool.label,
								})}
								disabled={selected >= pool.current}
								onclick={() => state.adjustChargeSpend(pool.id, 1)}
							>
								+
							</button>
						</div>
					</div>
				{/each}

				{#if state.poolBonus > 0 || state.chargeBonusFragments.length > 0 || state.autoBonusSummaries.length > 0}
					<div class="nimble-pool-spend__total">
						{#each state.autoBonusSummaries as summary (summary.id)}
							{#if summary.total > 0}
								<span class="nimble-pool-spend__total-part">
									+{summary.total}
									<span class="nimble-pool-spend__total-label">{summary.label}</span>
								</span>
							{/if}
						{/each}
						{#if state.poolBonus > 0}
							<span class="nimble-pool-spend__total-part">+{state.poolBonus}</span>
						{/if}
						{#each state.chargeBonusFragments as fragment, i (i)}
							<span class="nimble-pool-spend__total-part">
								{fragment.display}
								<span class="nimble-pool-spend__total-label">{fragment.label}</span>
							</span>
						{/each}
					</div>
				{/if}
			</div>
		</div>
	{/if}

	{#if division.rows.length > 0}
		<div class="nimble-pool-spend">
			<h5 class="lb">{division.heading}</h5>
			{#each division.rows as row (row.uuid)}
				<AmountStepper
					label={row.name}
					value={row.dice}
					minimum={0}
					limit={row.limit}
					shown={division.dice}
					words={{
						decrement: localize('NIMBLE.rollWindow.divideDice.decrement', { name: row.name }),
						increment: localize('NIMBLE.rollWindow.divideDice.increment', { name: row.name }),
						amount: row.name,
					}}
					onadjust={(delta) => division.adjust(row.uuid, delta)}
					onset={(value) => division.set(row.uuid, value)}
				/>
			{/each}
			<p class="nimble-pool-spend__total">{division.totalLine}</p>
		</div>
	{/if}

	{#each damageLines as damageEffect}
		<div class="frm">
			{#if damageEffect.damageType}
				{game.i18n.localize(damageTypes[damageEffect.damageType] || damageEffect.damageType)}:
			{/if}
			{displayFormula(damageEffect.formula, previewData)}
		</div>
	{/each}

	{#each state.optionSplits as split (split.key)}
		<div class="nimble-pool-spend">
			<h5 class="lb">{split.heading}</h5>
			{#each split.picks as pick (pick.key)}
				<AmountStepper
					label={pick.label}
					value={pick.amount}
					minimum={0}
					limit={pick.limit}
					shown={pick.cap}
					words={{
						decrement: localize('NIMBLE.useOptions.split.decrement', { pick: pick.label }),
						increment: localize('NIMBLE.useOptions.split.increment', { pick: pick.label }),
						amount: pick.label,
					}}
					onadjust={(delta) => state.adjustPick(split.key, pick.key, delta)}
					onset={(value) => state.setPick(split.key, pick.key, value)}
				/>
			{/each}
			<p class="nimble-pool-spend__total">{split.totalLine}</p>
		</div>
	{/each}
	{#if state.canHideRoll}
		<label class="check">
			<input type="checkbox" bind:checked={state.shouldRollBeHidden} />
			<i class="fa-solid fa-eye-slash" aria-hidden="true"></i>
			<span>{skillCheckDialog.hideRoll}</span>
		</label>
	{/if}
</RollWindow>

<style lang="scss">
	.spends,
	.range {
		margin: 0;
		font-size: 0.781rem;
		font-weight: 600;
		color: var(--nimble-ui-ink-muted);
	}

	.nimble-conditional-bonus {
		display: flex;
		flex-direction: column;
		gap: 6px;

		&__row {
			display: flex;
			flex-direction: column;
			gap: 4px;
		}

		&__label {
			font-size: 0.75rem;
			font-weight: 600;
		}

		&__choices {
			display: flex;
			gap: 4px;
		}

		&__choice {
			flex: 1;
			min-width: 0;
			width: auto;
			height: 30px;
			padding: 0 6px;
			border: 1px solid var(--nimble-ui-ring);
			border-radius: 4px;
			background: none;
			font-size: 0.75rem;
			font-weight: 700;
			color: var(--nimble-ui-ink);

			&:hover {
				border-color: var(--nimble-ui-highlight);
			}

			&--selected {
				border-color: var(--nimble-ui-highlight);
				background: var(--nimble-ui-soft);
			}
		}
	}

	.nimble-pool-spend {
		display: flex;
		flex-direction: column;
		gap: 6px;

		&__row {
			display: flex;
			align-items: center;
			justify-content: space-between;
			flex-wrap: wrap;
			gap: 6px 8px;
		}

		&__label {
			display: flex;
			align-items: center;
			gap: 6px;
			min-width: 0;
			font-size: 0.75rem;
			font-weight: 600;
		}

		&__dice,
		&__auto-faces {
			display: flex;
			flex-wrap: wrap;
			gap: 4px;
		}

		&__auto {
			display: flex;
			align-items: center;
			gap: 8px;
		}

		&__die,
		&__auto-face {
			display: grid;
			place-items: center;
			width: 28px;
			height: 28px;
			padding: 0;
			border: 1px solid var(--nimble-ui-ring);
			border-radius: 4px;
			background: none;
			font-size: 0.812rem;
			font-weight: 700;
			color: var(--nimble-ui-ink);
		}

		&__die:hover {
			border-color: var(--nimble-ui-highlight);
		}

		&__die--selected {
			border-color: var(--nimble-crimson);
			background: var(--nimble-crimson);
			color: var(--nimble-ui-fill-ink);
		}

		&__auto-total {
			font-weight: 700;
			font-variant-numeric: tabular-nums;
		}

		&__stepper {
			display: flex;
			align-items: center;
			gap: 6px;
		}

		&__stepper-btn {
			display: grid;
			place-items: center;
			width: 28px;
			height: 28px;
			padding: 0;
			border: 1px solid var(--nimble-ui-ring);
			border-radius: 4px;
			background: none;
			font-size: 0.875rem;
			font-weight: 700;
			color: var(--nimble-ui-ink);

			&:hover:not(:disabled) {
				border-color: var(--nimble-ui-highlight);
			}

			&:disabled {
				opacity: 0.4;
			}
		}

		&__stepper-value {
			display: flex;
			align-items: baseline;
			gap: 3px;
			font-size: 0.812rem;
			font-variant-numeric: tabular-nums;
		}

		&__stepper-available {
			font-size: 0.75rem;
			color: var(--nimble-ui-ink-muted);
		}

		&__total {
			display: flex;
			flex-wrap: wrap;
			justify-content: flex-end;
			gap: 4px 10px;
			margin: 0;
			font-size: 0.812rem;
			font-weight: 700;
			color: var(--nimble-ui-ink-muted);
		}

		&__total-part {
			display: inline-flex;
			align-items: baseline;
			gap: 3px;
		}

		&__total-label {
			font-size: 0.75rem;
			font-weight: 500;
			color: var(--nimble-ui-ink-muted);
		}
	}
</style>
