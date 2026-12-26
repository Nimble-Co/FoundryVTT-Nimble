import type { HitDiceCounts, ResourceCost, ResourceCostKind } from '#types/resourceCost.d.ts';
import {
	type HitDiceRow,
	hitDiceBoundsOf,
	hitDiceCount,
	hitDiceKey,
	hitDiceMaximum,
	hitDiceRowRange,
	hitDiceRowsOf,
	maximizesHitDice,
	pickHitDice,
} from '#utils/cost/hitDiceCost.js';
import { variableRangeOf } from '#utils/cost/resourceCost.js';
import { resourceCostText } from '#utils/cost/resourceCostWords.js';
import localize from '#utils/localize.js';

export interface VariableResourceCost {
	id: string;
	kind: ResourceCostKind;
	minimum: number;
	limit: number;
	amount: number;
}

/** One stepper row of a Hit Dice cost: the dice of one size. */
export interface HitDiceCostRow {
	/** The key of the pick in the amounts the window gives back. */
	key: string;
	size: number;
	amount: number;
	/** The range the stepper allows with the other rows as they are. */
	minimum: number;
	limit: number;
	/** What the hero has of the size, temporary dice in it. */
	have: number;
	temporary: number;
}

interface HitDiceCostEntry {
	cost: ResourceCost;
	id: string;
	rows: HitDiceRow[];
	bounds: ReturnType<typeof hitDiceBoundsOf>;
}

/**
 * The amounts the player chooses for the variable Spend or Sacrifice costs of a use, each kept
 * inside its range. A Hit Dice cost has one amount for each die size.
 */
export function resourceAmounts(actor: unknown, costs: readonly ResourceCost[]) {
	const payer = actor as never;
	const ranges = costs.flatMap((cost) => {
		const range = cost.id && cost.kind !== 'hitDice' ? variableRangeOf(payer, cost) : null;
		return range ? [{ id: cost.id as string, kind: cost.kind, ...range }] : [];
	});
	const hitDiceEntries: HitDiceCostEntry[] = costs.flatMap((cost) =>
		cost.kind === 'hitDice' && cost.id
			? [{ cost, id: cost.id, rows: hitDiceRowsOf(payer), bounds: hitDiceBoundsOf(cost) }]
			: [],
	);
	const firstPicks = hitDiceEntries.flatMap(({ cost, id }) =>
		Object.entries(pickHitDice(payer, cost)).map(([size, count]) => [
			hitDiceKey(id, Number(size)),
			count,
		]),
	);
	let amounts = $state<Record<string, number>>({
		...Object.fromEntries(ranges.map((range) => [range.id, range.minimum])),
		...Object.fromEntries(
			hitDiceEntries.flatMap(({ id, rows }) => rows.map((row) => [hitDiceKey(id, row.size), 0])),
		),
		...Object.fromEntries(firstPicks),
	});
	const variableCosts = $derived<VariableResourceCost[]>(
		ranges.map((range) => ({ ...range, amount: amounts[range.id] ?? range.minimum })),
	);

	function diceOf({ id, rows }: HitDiceCostEntry, from = amounts): HitDiceCounts {
		return Object.fromEntries(rows.map((row) => [row.size, from[hitDiceKey(id, row.size)] ?? 0]));
	}

	const hitDiceCosts = $derived(
		hitDiceEntries.map((entry) => {
			const dice = diceOf(entry);
			return {
				id: entry.id,
				rows: entry.rows.map(
					(row): HitDiceCostRow => ({
						key: hitDiceKey(entry.id, row.size),
						size: row.size,
						amount: dice[row.size] ?? 0,
						...hitDiceRowRange(row, dice, entry.bounds),
						have: row.current,
						temporary: row.temporary,
					}),
				),
			};
		}),
	);

	const hitDiceShort = $derived.by(() => {
		const short = hitDiceEntries.find(
			(entry) => hitDiceCount(diceOf(entry)) < entry.bounds.minimum,
		);
		if (!short) return '';
		return localize('NIMBLE.rollWindow.hitDiceShort', {
			cost: resourceCostText('hitDice', short.bounds.minimum),
		});
	});

	function setHitDice(key: string, value: number): boolean {
		for (const entry of hitDiceEntries) {
			const row = entry.rows.find((each) => hitDiceKey(entry.id, each.size) === key);
			if (!row) continue;
			const range = hitDiceRowRange(row, diceOf(entry), entry.bounds);
			const next = Number.isFinite(value) ? Math.floor(value) : range.minimum;
			amounts = { ...amounts, [key]: Math.clamp(next, range.minimum, range.limit) };
			return true;
		}
		return false;
	}

	function set(id: string, value: number) {
		if (setHitDice(id, value)) return;
		const range = ranges.find((candidate) => candidate.id === id);
		if (!range) return;
		const next = Number.isFinite(value) ? Math.floor(value) : range.minimum;
		amounts = { ...amounts, [id]: Math.clamp(next, range.minimum, range.limit) };
	}

	return {
		get amounts() {
			return amounts;
		},
		get variableCosts() {
			return variableCosts;
		},
		/** The Hit Dice costs, each with one stepper row for each die size the hero has. */
		get hitDiceCosts() {
			return hitDiceCosts;
		},
		/** Why the use is off: the picks of a Hit Dice cost are below its least count. */
		get hitDiceShort() {
			return hitDiceShort;
		},
		set,
		adjust(id: string, delta: number) {
			if (id in amounts) set(id, (amounts[id] ?? 0) + delta);
		},
		/**
		 * The costs with the chosen amounts in place. A Hit Dice cost gets its dice, and their sum
		 * when the Field Rest maximum gives it before the roll.
		 */
		chosen(): ResourceCost[] {
			return costs.map((cost) => {
				const entry = hitDiceEntries.find((each) => each.cost === cost);
				if (entry) {
					const dice = diceOf(entry);
					return {
						...cost,
						amount: hitDiceCount(dice),
						dice,
						...(maximizesHitDice(payer, cost) ? { rolled: hitDiceMaximum(dice) } : {}),
					};
				}
				return cost.id && cost.id in amounts ? { ...cost, amount: amounts[cost.id] } : cost;
			});
		},
	};
}
