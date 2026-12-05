import { formulaValue } from '#utils/rolls/displayFormula.ts';

/** The first dice term of a formula: how many dice, their faces, and where its count is written. */
export interface FirstDice {
	count: number;
	faces: number;
	/** The count is the text from `countStart` up to `dieIndex`, the `d`. Empty for "d6". */
	countStart: number;
	dieIndex: number;
}

/** Where the count of the dice before the `d` at `dieIndex` starts: digits or a balanced parenthesis. */
function countStartOf(formula: string, dieIndex: number): number {
	let start = dieIndex;
	if (formula[start - 1] === ')') {
		let depth = 0;
		for (let index = start - 1; index >= 0; index -= 1) {
			if (formula[index] === ')') depth += 1;
			if (formula[index] === '(') depth -= 1;
			if (depth === 0) return index;
		}
		return dieIndex;
	}
	while (start > 0 && /\d/.test(formula[start - 1] ?? '')) start -= 1;
	return start;
}

function workedOutCount(text: string, rollData: Record<string, unknown>): number | null {
	const value = formulaValue(text, rollData);
	return value === null ? null : Math.max(0, Math.floor(value));
}

function countOf(text: string, rollData: Record<string, unknown>): number {
	if (text === '') return 1;
	if (/^\d+$/.test(text)) return Number(text);
	return workedOutCount(text, rollData) ?? 0;
}

/**
 * The formula with each count in parentheses before a `d` written as a number. A die reads
 * such a count only once the roll is evaluated, so the roll would see one die before that.
 */
export function withDiceCountsWorkedOut(
	formula: string,
	rollData: Record<string, unknown>,
): string {
	let result = formula;
	const matches = [...formula.matchAll(/\)d\d/g)].reverse();
	for (const match of matches) {
		const dieIndex = (match.index ?? 0) + 1;
		const countStart = countStartOf(result, dieIndex);
		if (countStart === dieIndex || /[a-z_]/i.test(result[countStart - 1] ?? '')) continue;
		const count = workedOutCount(result.slice(countStart, dieIndex), rollData);
		if (count === null) continue;
		result = `${result.slice(0, countStart)}${count}${result.slice(dieIndex)}`;
	}
	return result;
}

/** The first dice of a formula, with the count worked out from the roll data, or null. */
export function firstDiceOf(formula: string, rollData: Record<string, unknown>): FirstDice | null {
	const pattern = /d(\d+)/gi;
	for (const match of formula.matchAll(pattern)) {
		const dieIndex = match.index ?? 0;
		const before = formula[dieIndex - 1] ?? '';
		if (/[a-z_@.]/i.test(before)) continue;
		const countStart = countStartOf(formula, dieIndex);
		return {
			count: countOf(formula.slice(countStart, dieIndex), rollData),
			faces: Number(match[1]),
			countStart,
			dieIndex,
		};
	}
	return null;
}

/**
 * Whether the formula throws no dice at all: it has dice, each comes to a count of 0 with the roll
 * data, and it adds nothing else. Such a damage step, as a cost of 0 mana makes, does not roll.
 */
export function throwsNoDice(formula: string, rollData: Record<string, unknown>): boolean {
	const dice: [number, number][] = [];
	for (const match of formula.matchAll(/d(\d+)/gi)) {
		const dieIndex = match.index ?? 0;
		if (/[a-z_@.]/i.test(formula[dieIndex - 1] ?? '')) continue;
		const countStart = countStartOf(formula, dieIndex);
		if (countOf(formula.slice(countStart, dieIndex), rollData) > 0) return false;
		dice.push([countStart, dieIndex + match[0].length]);
	}
	if (dice.length === 0) return false;
	let rest = formula;
	for (const [start, end] of dice.reverse()) rest = `${rest.slice(0, start)}${rest.slice(end)}`;
	return /^[\s+()]*$/.test(rest);
}

/** The damage steps that throw dice: the first one always, and each later one that throws any. */
export function stepsThatThrowDice<T>(
	steps: readonly T[],
	formulaOf: (step: T) => string,
	rollData: Record<string, unknown>,
): T[] {
	return steps.filter((step, index) => index === 0 || !throwsNoDice(formulaOf(step), rollData));
}
