import type { HitDiceCounts, ResourceCost } from '#types/resourceCost.d.ts';
import type { CostPayer, PaidUseCost } from '#types/useCost.d.ts';
import { hitDiceOfCharacter } from '../actor/hitDiceBySize.js';
import { hitDiceUpdate, spendHitDice } from '../actor/temporaryHitDice.js';

/** What the hero has of one Hit Die size. `temporary` is the part of `current` a grant gave. */
interface HitDiceRow {
	size: number;
	current: number;
	temporary: number;
}

type HitDiceTaken = NonNullable<PaidUseCost['hitDice']>;

interface HitDiceHolder {
	classes?: Record<string, { system?: { hitDieSize?: number; classLevel?: number } }>;
	system?: { attributes?: Parameters<typeof hitDiceOfCharacter>[1] };
}

/** The Hit Die sizes the hero has 1 or more of, largest first. None for a creature with no classes. */
function hitDiceRowsOf(actor: CostPayer): HitDiceRow[] {
	const holder = (actor ?? {}) as HitDiceHolder;
	const bySize = hitDiceOfCharacter(
		Object.values(holder.classes ?? {}),
		holder.system?.attributes ?? {},
	);
	return Object.entries(bySize)
		.map(([size, { current, temporary }]) => ({ size: Number(size), current, temporary }))
		.filter((row) => row.current > 0)
		.sort((a, b) => b.size - a.size);
}

/** Every Hit Die the hero has, of all sizes. */
function hitDiceHave(actor: CostPayer): number {
	return hitDiceRowsOf(actor).reduce((sum, row) => sum + row.current, 0);
}

/** The key of one size's pick in the amounts the roll window gives back. */
function hitDiceKey(costId: string, size: number): string {
	return `${costId}:d${size}`;
}

function wholeCount(value: unknown): number {
	const count = Math.floor(Number(value));
	return Number.isFinite(count) ? Math.max(0, count) : 0;
}

/** The least and the most Hit Dice the cost spends in all. An empty max has no cap. */
function hitDiceBoundsOf(cost: ResourceCost): { minimum: number; cap: number } {
	if (cost.spend.mode !== 'variable') {
		const amount = wholeCount(cost.amount);
		return { minimum: amount, cap: amount };
	}
	const max = String(cost.spend.max ?? '').trim();
	const minimum = wholeCount(cost.spend.min);
	return {
		minimum,
		cap: max === '' ? Number.POSITIVE_INFINITY : Math.max(minimum, wholeCount(max)),
	};
}

/** How many dice the counts hold, of all sizes. */
function hitDiceCount(dice: HitDiceCounts): number {
	return Object.values(dice).reduce((sum, count) => sum + count, 0);
}

/**
 * The range one size's stepper allows with the other picks as they are: no size goes above what
 * the hero has of it, and the total stays at or below the cost's most count. The least count does
 * not hold a row, so the player can move a die to another size.
 */
function hitDiceRowRange(
	row: HitDiceRow,
	dice: HitDiceCounts,
	{ cap }: { minimum: number; cap: number },
): { minimum: number; limit: number } {
	const others = hitDiceCount(dice) - (dice[row.size] ?? 0);
	return { minimum: 0, limit: Math.max(0, Math.min(row.current, cap - others)) };
}

/**
 * The count of each size the use spends: the player's picks, each kept to what the hero has, the
 * total cut down to the cap from the smallest size and filled up to the minimum from the largest.
 */
function pickHitDice(
	actor: CostPayer,
	cost: ResourceCost,
	chosen: Record<string, number> = {},
): HitDiceCounts {
	const rows = hitDiceRowsOf(actor);
	const { minimum, cap } = hitDiceBoundsOf(cost);
	const dice: HitDiceCounts = Object.fromEntries(
		rows.map((row) => [
			row.size,
			Math.min(row.current, wholeCount(chosen[hitDiceKey(cost.id ?? '', row.size)])),
		]),
	);
	for (const row of [...rows].reverse()) {
		const over = hitDiceCount(dice) - cap;
		if (over > 0) dice[row.size] -= Math.min(over, dice[row.size]);
	}
	for (const row of rows) {
		const short = minimum - hitDiceCount(dice);
		if (short > 0) dice[row.size] += Math.min(short, row.current - dice[row.size]);
	}
	return Object.fromEntries(Object.entries(dice).filter(([, count]) => count > 0));
}

/** "2d8 + 1d6", largest size first; empty for no dice. */
function hitDiceFormula(dice: HitDiceCounts): string {
	return Object.entries(dice)
		.filter(([, count]) => count > 0)
		.sort(([a], [b]) => Number(b) - Number(a))
		.map(([size, count]) => `${count}d${size}`)
		.join(' + ');
}

/** The cost uses the Field Rest maximize rules, and the hero has one (Odd Constitution). */
function maximizesHitDice(actor: CostPayer, cost: ResourceCost): boolean {
	const attributes = (actor as HitDiceHolder | null)?.system?.attributes as
		| { maximizeHitDice?: boolean }
		| undefined;
	return cost.fieldRestMaximize === true && attributes?.maximizeHitDice === true;
}

/** The sum of the dice at their maximum. */
function hitDiceMaximum(dice: HitDiceCounts): number {
	return Object.entries(dice).reduce((sum, [size, count]) => sum + Number(size) * count, 0);
}

/**
 * The cost with its dice picked and rolled once. It keeps its least count, so the check after the
 * window still refuses a hero who has fewer dice now. Too few dice are not rolled.
 */
async function settleHitDiceCost(
	actor: CostPayer,
	cost: ResourceCost,
	chosen: Record<string, number> = {},
): Promise<ResourceCost> {
	const dice = pickHitDice(actor, cost, chosen);
	const formula = hitDiceFormula(dice);
	const settled: ResourceCost = {
		...cost,
		amount: hitDiceCount(dice),
		dice,
		roll: formula,
		rolled: 0,
	};
	if (!formula || hitDiceCount(dice) < hitDiceBoundsOf(cost).minimum) return settled;
	const roll = await new Roll(formula).evaluate({ maximize: maximizesHitDice(actor, cost) });
	return { ...settled, rolled: wholeCount(roll.total) };
}

interface HitDiceStore {
	system?: { attributes?: { hitDice?: Record<string, { current?: number; temporary?: number }> } };
	update?(changes: Record<string, unknown>): Promise<unknown>;
}

/**
 * Take the dice from the hero, temporary dice of each size first. Null, with nothing taken, when
 * the hero has too few of a size.
 */
async function takeHitDice(actor: CostPayer, dice: HitDiceCounts): Promise<HitDiceTaken | null> {
	const rows = new Map(hitDiceRowsOf(actor).map((row) => [row.size, row]));
	const taken: HitDiceTaken = {};
	const changes: Record<string, number> = {};
	for (const [size, count] of Object.entries(dice)) {
		if (count < 1) continue;
		const row = rows.get(Number(size));
		if (!row || row.current < count) return null;
		const left = spendHitDice(row, count);
		taken[size] = { count, temporary: row.temporary - left.temporary };
		Object.assign(changes, hitDiceUpdate(size, left));
	}
	if (Object.keys(changes).length > 0) await (actor as HitDiceStore | null)?.update?.(changes);
	return taken;
}

/** Give back the dice a use took, the temporary ones to the temporary count. */
async function returnHitDice(actor: CostPayer, taken: HitDiceTaken): Promise<void> {
	const store = actor as HitDiceStore | null;
	const stored = store?.system?.attributes?.hitDice ?? {};
	const changes: Record<string, number> = {};
	for (const [size, { count, temporary }] of Object.entries(taken)) {
		if (count < 1) continue;
		const current = wholeCount(stored[size]?.current);
		const temp = wholeCount(stored[size]?.temporary);
		Object.assign(
			changes,
			hitDiceUpdate(size, { current: current + count, temporary: temp + temporary }),
		);
	}
	if (Object.keys(changes).length > 0) await store?.update?.(changes);
}

export type { HitDiceRow, HitDiceTaken };
export {
	hitDiceBoundsOf,
	hitDiceCount,
	hitDiceFormula,
	hitDiceHave,
	hitDiceKey,
	hitDiceMaximum,
	hitDiceRowRange,
	hitDiceRowsOf,
	maximizesHitDice,
	pickHitDice,
	returnHitDice,
	settleHitDiceCost,
	takeHitDice,
};
