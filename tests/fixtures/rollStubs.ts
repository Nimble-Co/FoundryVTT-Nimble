type DieResult = foundry.dice.terms.Die['results'][number];

/**
 * A stand-in for Foundry's `Roll` that rolls one die term: each new roll gives the next list of
 * `rolls`. The formulas it was made with go in `formulas`.
 */
export function queuedDiceRollClass(rolls: object[][], formulas: string[] = []) {
	const queue = [...rolls];
	return class {
		terms: foundry.dice.terms.Die[];
		constructor(formula: string) {
			formulas.push(formula);
			const [, count, faces] = /^(\d+)d(\d+)/.exec(formula) ?? [];
			const term = new foundry.dice.terms.Die({ number: Number(count), faces: Number(faces) });
			term.results = (queue.shift() ?? []) as DieResult[];
			this.terms = [term];
		}
		async evaluate() {
			return this;
		}
	};
}

/**
 * A stand-in for Foundry's `Roll` whose formula is a number. Its total is `nextTotal()`, or the
 * formula read as a number when that gives undefined.
 */
export function numericRollClass(nextTotal: () => number | undefined = () => undefined) {
	return class {
		formula: string;
		total = 0;
		constructor(formula: string) {
			this.formula = formula;
		}
		async evaluate() {
			this.total = nextTotal() ?? Number(this.formula);
			return this;
		}
		toJSON() {
			return { formula: this.formula, total: this.total };
		}
	};
}
