import type { ResourceCost, ResourceCostRollData } from '#types/resourceCost.d.ts';
import type { CostPayer } from '#types/useCost.d.ts';
import type { ResourceCostRule } from '../../models/rules/resourceCost.js';
import localize from '../localize.js';
import { hitDiceFormula, settleHitDiceCost } from './hitDiceCost.js';
import {
	canSpendResource,
	isRolledCost,
	lowestAmountOf,
	resourceKind,
	settleResourceCost,
	usedBefore,
} from './resourceCost.js';
import { resourceCostText, woundsWord } from './resourceCostWords.js';

interface ItemWithRules {
	rules?: ReadonlyMap<string, { type: string; disabled?: boolean }>;
}

function resourceCostRules(item: ItemWithRules): ResourceCostRule[] {
	return [...(item.rules?.values() ?? [])].filter(
		(rule): rule is ResourceCostRule => rule.type === 'resourceCost' && !rule.disabled,
	);
}

/** Whether the item has a Spend or Sacrifice rule, so its formulas can read `@cost`. */
function hasResourceCostRules(item: ItemWithRules): boolean {
	return resourceCostRules(item).length > 0;
}

/** The Spend or Sacrifice costs of one use of the item. A use free of mana leaves out its mana. */
function resourceCostsOfUse(
	item: ItemWithRules,
	{ freeOfMana = false }: { freeOfMana?: boolean } = {},
): ResourceCost[] {
	return resourceCostRules(item)
		.filter((rule) => rule.appliesTo())
		.map((rule) => rule.resourceCost)
		.filter(
			(cost) =>
				(cost.spend.mode === 'variable' || isRolledCost(cost) || Number(cost.amount) > 0) &&
				!(freeOfMana && cost.kind === 'mana'),
		);
}

/**
 * The costs with their amounts fixed for this use: the amounts the player chose, keyed by the
 * cost's id (Hit Dice by the id and the size), and the rolls rolled now.
 */
async function settleResourceCosts(
	actor: CostPayer,
	costs: readonly ResourceCost[],
	chosen: Record<string, number> = {},
): Promise<ResourceCost[]> {
	const settled: ResourceCost[] = [];
	for (const cost of costs) {
		settled.push(
			cost.kind === 'hitDice'
				? await settleHitDiceCost(actor, cost, chosen)
				: await settleResourceCost(actor, cost, cost.id ? chosen[cost.id] : undefined),
		);
	}
	return settled;
}

/**
 * What the use spends or sacrifices of each kind, for `@cost.mana` and the others, and the sum
 * the spent Hit Dice rolled as `@cost.hitDiceRoll`. Before the roll, that reads as the dice.
 */
function resourceCostRollData(
	costs: ReadonlyArray<Pick<ResourceCost, 'kind' | 'amount' | 'dice' | 'rolled'>>,
): ResourceCostRollData {
	const totals: ResourceCostRollData = {
		mana: 0,
		hp: 0,
		tempHp: 0,
		wounds: 0,
		hitDice: 0,
		hitDiceRoll: 0,
	};
	const hitDiceRolls: Array<number | string> = [];
	for (const cost of costs) {
		totals[cost.kind] += Math.max(0, Number(cost.amount) || 0);
		if (cost.kind === 'hitDice') hitDiceRolls.push(cost.rolled ?? hitDiceFormula(cost.dice ?? {}));
	}
	const rolls = hitDiceRolls.filter((roll) => roll !== '');
	if (rolls.every((roll) => typeof roll === 'number')) {
		totals.hitDiceRoll = rolls.reduce((sum, roll) => sum + roll, 0);
	} else {
		const dice = rolls.join(' + ');
		totals.hitDiceRoll = /\s[+-]\s/.test(dice) ? `(${dice})` : dice;
	}
	return totals;
}

/**
 * "<source> needs 3 mana. You have 2." `available` is what the creature has for this cost, when
 * an earlier cost of the same use takes some of it first.
 */
function notEnoughNotice(
	actor: CostPayer,
	cost: ResourceCost,
	available = resourceKind(cost.kind).have(actor),
): string {
	const amount = lowestAmountOf(actor, cost) ?? 0;
	return localize(resourceKind(cost.kind).notEnoughKey, {
		source: cost.source ?? '',
		amount: String(amount),
		cost: resourceCostText(cost.kind, amount),
		wounds: woundsWord(amount),
		available: String(available),
	});
}

/**
 * The notice for the first cost the creature cannot cover, or null when it covers them all. Each
 * cost is checked against what is left after the costs before it.
 */
function resourceCostRefusal(actor: CostPayer, costs: readonly ResourceCost[]): string | null {
	const used = usedBefore(costs, (cost) => lowestAmountOf(actor, cost) ?? 0);
	const index = costs.findIndex((cost, each) => !canSpendResource(actor, cost, used[each]));
	if (index < 0) return null;
	const short = costs[index];
	return notEnoughNotice(
		actor,
		short,
		Math.max(0, resourceKind(short.kind).have(actor) - used[index]),
	);
}

/** Show the notice for the first cost the creature cannot cover. True when there is one. */
function refuseResourceCosts(actor: CostPayer, costs: readonly ResourceCost[]): boolean {
	const refusal = resourceCostRefusal(actor, costs);
	if (refusal) ui.notifications?.error(refusal);
	return refusal !== null;
}

export {
	hasResourceCostRules,
	notEnoughNotice,
	refuseResourceCosts,
	resourceCostRefusal,
	resourceCostRollData,
	resourceCostsOfUse,
	settleResourceCosts,
};
