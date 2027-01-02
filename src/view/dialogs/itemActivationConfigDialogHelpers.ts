import { healsTheUser } from '#stepKinds/healing/healsTheUser.ts';
import type {
	AutoBonusSummary,
	SpendableChargePool,
	SpendablePool,
	VariableChargeSpend,
} from '#types/components/ItemActivationConfigDialog.d.ts';
import type { ApplyEffectNode, DamageNode, EffectNode, HealingNode } from '#types/effectTree.js';
import type { ResourceCost } from '#types/resourceCost.d.ts';
import { getPools as getChargePools } from '#utils/chargePool/chargePoolSync.js';
import { getChargeConsumers, getFixedChargeCostsByPool } from '#utils/chargePool/helpers.js';
import type { CharacterActorLike, RuleBackedItem } from '#utils/chargePool/types.js';
import { resourceCostRollData } from '#utils/cost/itemResourceCosts.js';
import { resourceCostText } from '#utils/cost/resourceCostWords.js';
import { stepsThatThrowDice } from '#utils/damage/firstDiceOf.js';
import { getPools as getDicePools } from '#utils/dicePool/dicePoolSync.js';
import localize from '#utils/localize.js';
import { displayFormula } from '#utils/rolls/displayFormula.ts';
import { flattenEffectsTree } from '../../utils/treeManipulation/flattenEffectsTree.js';
import { rolledByTheCost } from './rollsDiceNow.ts';

/**
 * Snapshot the actor's rolled dice pools that currently have rolled faces.
 * Used at dialog-open time so the UI is stable if pool state changes mid-dialog.
 */
export function extractRolledPools(actor: Actor): SpendablePool[] {
	return getDicePools(actor)
		.filter((pool) => pool.faces.length > 0)
		.map((pool) => ({
			id: pool.id,
			identifier: pool.identifier,
			label: pool.label,
			dieSize: pool.dieSize,
			faces: [...pool.faces],
			consumption: pool.consumption ?? 'manual',
			bonusOnAttackDelivery: pool.bonusOnAttackDelivery ?? null,
		}));
}

/**
 * Snapshot the actor's charge pools that roll dice on spend (Combat Dice,
 * Mana Dice). Skips zero-current pools, pools without a die-size hint, and
 * pools flagged `hidden` (those are internal gates, not resources the player
 * chooses to spend here), and pools flagged `spentByFeaturesOnly`.
 */
export function extractSpendableChargePools(actor: Actor): SpendableChargePool[] {
	return getChargePools(actor)
		.filter(
			(pool): pool is typeof pool & { dieSize: string } =>
				pool.dieSize != null && pool.current > 0 && !pool.hidden && !pool.spentByFeaturesOnly,
		)
		.map((pool) => ({
			id: pool.id,
			identifier: pool.identifier,
			label: pool.label,
			dieSize: pool.dieSize,
			current: pool.current,
			max: pool.max,
		}));
}

/**
 * The charge pools this item spends a player-chosen amount from, with the
 * bounds that choice has to stay inside. Unlike `extractSpendableChargePools`,
 * which offers every rollable pool on the actor as an attack bonus, a variable
 * spend belongs to the item being activated: the amount chosen is what the
 * activation does, not a rider on it, so the item's own effect formulas read it
 * back as `@spent`.
 *
 * The bounds are taken against what is left once the item's own fixed charge
 * costs on the same pool are reserved, because those are deducted after the
 * variable spend.
 *
 * A pool with fewer charges than the consumer's minimum is dropped rather than
 * offered at 0 — there is nothing to choose.
 */
export function extractVariableChargeSpends(actor: Actor, item: Item): VariableChargeSpend[] {
	const consumers = getChargeConsumers(actor as CharacterActorLike, item as RuleBackedItem, {
		includeVariable: true,
	}).filter((consumer) => consumer.variable);
	if (consumers.length === 0) return [];

	const fixedCosts = getFixedChargeCostsByPool(actor as CharacterActorLike, item as RuleBackedItem);
	const pools = getChargePools(actor);
	const spends: VariableChargeSpend[] = [];

	for (const consumer of consumers) {
		const pool = pools.find((candidate) => candidate.id === consumer.poolId);
		if (!pool || pool.hidden) continue;

		const minimum = Math.max(1, consumer.cost);
		const available = Math.max(0, pool.current - (fixedCosts.get(pool.id) ?? 0));
		const limit = consumer.maxCost === null ? available : Math.min(consumer.maxCost, available);
		if (limit < minimum) continue;

		spends.push({ poolId: pool.id, label: pool.label, minimum, limit });
	}

	return spends;
}

/**
 * Per-pool summary of every face plus its sum. autoBonus pools auto-apply
 * to every qualifying attack with no opt-in and no consumption.
 */
export function buildAutoBonusSummaries(autoBonusPools: SpendablePool[]): AutoBonusSummary[] {
	return autoBonusPools.map((pool) => ({
		id: pool.id,
		label: pool.label,
		faces: pool.faces,
		total: pool.faces.reduce((sum, face) => sum + face, 0),
	}));
}

/**
 * Foundry roll-formula fragment for the autoBonus pools, with each face
 * appended as `+N[Label]` so the roll tooltip credits the source pool.
 */
export function buildAutoBonusFormula(autoBonusPools: SpendablePool[]): string {
	return autoBonusPools
		.flatMap((pool) => pool.faces.map((face) => `+${face}[${pool.label}]`))
		.join('');
}

/**
 * A damage step that the top line of the roll window tells, and the damage box leaves out: at the
 * root, with no dice of its own, and it reads `@cost`, as Rising Phoenix's `@cost.hitDiceRoll`.
 */
function toldInTopLine(step: { parentContext?: string | null; formula?: string }): boolean {
	return !step.parentContext && rolledByTheCost(step.formula);
}

/** A damage step of the roll window: what it rolls, and whether the top line tells it. */
export interface WindowDamage {
	formula: string;
	damageType?: string;
	toldInTopLine?: boolean;
}

/**
 * Walk the item's activation effects tree and collect top-level damage
 * effects (excluding conditional damage like criticalHit / miss / hit /
 * failedSaveBy). Also pulls damage out of savingThrow#sharedRolls.
 *
 * The first entry gives the window the formula it sends for the first damage roll, so a step that
 * the top line tells stays in, marked `toldInTopLine`; only the damage box leaves it out.
 *
 * An item with no damage at all returns nothing rather than a `0` placeholder:
 * the callers that need a formula already default to `'0'`, and the dialog's
 * preview would otherwise show a bare `0` for an activation that rolls
 * healing, or nothing at all.
 */
export function extractDamageEffectsFromItem(
	item: Item,
	preparedEffects?: unknown[],
): WindowDamage[] {
	const effects =
		preparedEffects ??
		(item.system as { activation?: { effects?: unknown[] } } | undefined)?.activation?.effects ??
		[];
	const allDamageEffects: WindowDamage[] = [];

	const flattened = flattenEffectsTree(effects as Parameters<typeof flattenEffectsTree>[0]);
	for (const effect of flattened) {
		const ctx = (effect as { parentContext?: string }).parentContext;
		const isConditional =
			(ctx && ['criticalHit', 'miss', 'hit'].includes(ctx)) || ctx?.startsWith('failedSaveBy');

		if ((effect as { type?: string }).type === 'damage' && !isConditional) {
			allDamageEffects.push({
				formula: (effect as { formula?: string }).formula || '0',
				damageType: (effect as { damageType?: string }).damageType,
				...(toldInTopLine(effect) ? { toldInTopLine: true } : {}),
			});
		}
	}

	for (const effect of effects as Array<{ type?: string; sharedRolls?: unknown[] }>) {
		if (effect.type === 'savingThrow' && effect.sharedRolls) {
			for (const sharedRoll of effect.sharedRolls as Array<{
				type?: string;
				formula?: string;
				damageType?: string;
			}>) {
				if (sharedRoll.type === 'damage') {
					const exists = allDamageEffects.some(
						(d) => d.formula === sharedRoll.formula && d.damageType === sharedRoll.damageType,
					);
					if (!exists) {
						allDamageEffects.push({
							formula: sharedRoll.formula || '0',
							damageType: sharedRoll.damageType,
						});
					}
				}
			}
		}
	}

	return allDamageEffects;
}

/** The roll data of the window's damage lines: `@cost` is what the player chose to spend. */
export function previewRollData(
	rollData: Record<string, unknown>,
	costs: ReadonlyArray<Pick<ResourceCost, 'kind' | 'amount' | 'dice'>>,
): Record<string, unknown> {
	return { ...rollData, cost: resourceCostRollData(costs) };
}

const COST_HEALING_KEYS: { readonly [K in HealingNode['healingType']]: string } = {
	healing: 'hp',
	tempHealing: 'tempHp',
	setHp: 'setHp',
};

/** "Spend 3 Hit Dice" for the roll button, or empty when the use spends no Hit Dice. */
export function spendButtonLabel(chosen: readonly Pick<ResourceCost, 'kind' | 'amount'>[]): string {
	const count = chosen
		.filter((cost) => cost.kind === 'hitDice')
		.reduce((sum, cost) => sum + Math.max(0, Number(cost.amount) || 0), 0);
	if (count < 1) return '';
	return localize('NIMBLE.rollWindow.spendCost', { cost: resourceCostText('hitDice', count) });
}

/**
 * What the healing steps that read `@cost` do with the amounts the player chose: "Your target
 * heals 2d8 + 4." A use with no target, and a step that goes to the user, heals the user.
 */
export function costHealingLine(item: Item, rollData: Record<string, unknown>): string {
	const activation = (
		item.system as {
			activation?: { effects?: unknown[]; targets?: { count?: number } };
		}
	)?.activation;
	const who = Number(activation?.targets?.count ?? 0) > 0 ? 'target' : 'self';
	return flattenEffectsTree((activation?.effects ?? []) as Parameters<typeof flattenEffectsTree>[0])
		.filter((node) => {
			const step = node as { type?: string; formula?: string; parentContext?: string | null };
			return step.type === 'healing' && !step.parentContext && /@cost\b/.test(step.formula ?? '');
		})
		.map((node) => {
			const step = node as HealingNode;
			const kind = COST_HEALING_KEYS[step.healingType];
			const to = healsTheUser(step) ? 'self' : who;
			return localize(`NIMBLE.rollWindow.costHealing.${to}.${kind}`, {
				formula: displayFormula(step.formula ?? '0', rollData),
			});
		})
		.join(' ');
}

/**
 * What the damage steps that the top line tells deal with the amounts the player chose, and the
 * conditions the steps of the use give the targets: "Each target takes 2d10 Fire damage and is
 * Smoldering." `firstDamage` is the window's first damage step, with what the player added to it.
 */
export function costDamageLine(
	item: Item,
	rollData: Record<string, unknown>,
	firstDamage?: WindowDamage,
): string {
	const steps = flattenEffectsTree(
		((item.system as { activation?: { effects?: EffectNode[] } })?.activation?.effects ??
			[]) as Parameters<typeof flattenEffectsTree>[0],
	).filter((node) => !node.parentContext) as EffectNode[];
	const damage = steps.filter(
		(step): step is DamageNode => step.type === 'damage' && toldInTopLine(step),
	);
	if (damage.length === 0) return '';
	const effects = (
		item as { effects?: { get(id: string): { statuses?: Iterable<string> } | undefined } }
	).effects;
	const conditionNames = CONFIG.NIMBLE.conditions as Record<string, string>;
	const conditions = [
		...new Set(
			steps
				.filter(
					(step): step is ApplyEffectNode =>
						step.type === 'applyEffect' && step.recipient === 'targets',
				)
				.flatMap((step) => [
					...(effects?.get(step.effectId ?? '')?.statuses ?? []),
					...(step.condition ? [step.condition] : []),
				]),
		),
	].map((status) => localize(conditionNames[status] ?? status));
	const damageTypes = CONFIG.NIMBLE.damageTypes as Record<string, string>;
	const conditionList = new Intl.ListFormat(game.i18n?.lang ?? 'en', {
		type: 'conjunction',
	}).format(conditions);
	return damage
		.map((step, index) => {
			const last = index === damage.length - 1 && conditions.length > 0;
			const formula =
				index === 0 && firstDamage?.toldInTopLine ? firstDamage.formula : step.formula || '0';
			return localize(`NIMBLE.rollWindow.costDamage.${last ? 'withConditions' : 'plain'}`, {
				formula: displayFormula(formula, rollData),
				type: localize(damageTypes[step.damageType] ?? step.damageType),
				conditions: conditionList,
			});
		})
		.join(' ');
}

/**
 * The damage box: the lines the roll will throw. A later step that throws no dice is left off, and
 * so is a step that the top line tells.
 */
export function damagePreviewsWithDice<T extends { formula: string; toldInTopLine?: boolean }>(
	previews: readonly T[],
	rollData: Record<string, unknown>,
): T[] {
	return stepsThatThrowDice(previews, ({ formula }) => formula, rollData).filter(
		(preview) => !preview.toldInTopLine,
	);
}
