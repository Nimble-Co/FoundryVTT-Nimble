import type { CardResourceCost, ResourceCost, ResourceCostKind } from '#types/resourceCost.d.ts';
import localize from '../localize.js';

const ONE_OF = { wounds: 'wound', hitDice: 'hitDie' } as const;

/** "3 mana", "14 HP", "10 temp HP", "1 Wound", "1d4 Wounds", "1 Hit Die". */
function resourceCostText(kind: ResourceCostKind, amount: number | string): string {
	const key = kind in ONE_OF && Number(amount) === 1 ? ONE_OF[kind as keyof typeof ONE_OF] : kind;
	return localize(`NIMBLE.resourceCosts.card.${key}`, { amount: String(amount) });
}

/** "Wound" for 1, else "Wounds". */
function woundsWord(count: number): string {
	return localize(`NIMBLE.resourceCosts.${count === 1 ? 'woundWord' : 'woundsWord'}`);
}

/**
 * "Cost: 3 mana (<source>)". A rolled cost shows the amount it rolled. Hit Dice add their roll:
 * "Cost: 2 Hit Dice (<source>). Roll 2d8: 11".
 */
function cardCostLine(cost: CardResourceCost): string {
	const line = localize('NIMBLE.resourceCosts.cardLine', {
		cost: resourceCostText(cost.kind, cost.amount),
		source: cost.source,
	});
	if (cost.kind !== 'hitDice' || !cost.roll) return line;
	return localize('NIMBLE.resourceCosts.hitDiceRollLine', {
		line,
		roll: cost.roll,
		total: String(cost.rolled ?? 0),
	});
}

/** A rolled amount before its roll reads as the roll, such as "1d4". */
function amountText(cost: ResourceCost): number | string {
	const amount = Number(cost.amount);
	return Number.isFinite(amount) ? amount : String(cost.amount);
}

/** The words of the roll window spend line: what the use spends, and what it sacrifices. */
function rollWindowCostParts(costs: readonly ResourceCost[]): {
	spends: string[];
	sacrifices: string[];
} {
	const spends: string[] = [];
	const sacrifices: string[] = [];
	for (const cost of costs) {
		const amount = amountText(cost);
		if (cost.kind === 'mana') {
			spends.push(localize('NIMBLE.resourceCosts.dialog.mana', { amount: String(amount) }));
		} else if (cost.kind === 'tempHp' || cost.kind === 'hitDice') {
			spends.push(resourceCostText(cost.kind, amount));
		} else {
			sacrifices.push(resourceCostText(cost.kind, amount));
		}
	}
	return { spends, sacrifices };
}

/** "<option> (2 mana)", "<option> (1+ mana)", or the name alone for no cost. */
function optionEntryText(name: string, cost: ResourceCost): string {
	const { spend } = cost;
	const amount =
		spend.mode === 'variable'
			? localize('NIMBLE.useOptions.atLeast', { amount: spend.min })
			: amountText(cost);
	if (spend.mode === 'fixed' && Number(amount) === 0) return name;
	return localize('NIMBLE.useOptions.entry', { name, cost: resourceCostText(cost.kind, amount) });
}

/** The card record of a use's costs. A cost that took nothing has no line. */
function cardCostsOf(costs: readonly ResourceCost[]): CardResourceCost[] {
	return costs
		.filter((cost) => Number(cost.amount) > 0)
		.map((cost) => ({
			kind: cost.kind,
			amount: Number(cost.amount),
			source: cost.source ?? '',
			...(cost.roll ? { roll: cost.roll } : {}),
			...(cost.kind === 'hitDice' ? { rolled: cost.rolled ?? 0 } : {}),
		}));
}

export {
	cardCostLine,
	cardCostsOf,
	optionEntryText,
	resourceCostText,
	rollWindowCostParts,
	woundsWord,
};
