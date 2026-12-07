import localize from '#utils/localize.js';

function joinWithAnd(parts: readonly string[]): string {
	return parts
		.filter(Boolean)
		.reduce(
			(first, second) =>
				first ? localize('NIMBLE.rollWindow.spendBoth', { first, second }) : second,
			'',
		);
}

const ROLL_TEXT = {
	spends: 'NIMBLE.rollWindow.spends',
	sacrifices: 'NIMBLE.rollWindow.sacrifices',
	both: 'NIMBLE.rollWindow.spendsAndSacrifices',
};
const USE_TEXT = {
	spends: 'NIMBLE.rollWindow.useSpends',
	sacrifices: 'NIMBLE.rollWindow.useSacrifices',
	both: 'NIMBLE.rollWindow.useSpendsAndSacrifices',
};

/**
 * "When you roll, it spends 1 action and 2 Mana and you sacrifice 14 HP."; "This spends 1 action."
 * for a use with nothing to roll; empty when the use spends nothing.
 */
export function rollSpendLine(
	actions = 0,
	other: string | readonly string[] = '',
	sacrificed: readonly string[] = [],
	{ rolls = true }: { rolls?: boolean } = {},
): string {
	const text = rolls ? ROLL_TEXT : USE_TEXT;
	const actionWords =
		actions > 0
			? localize(`NIMBLE.rollWindow.${actions > 1 ? 'spendActions' : 'spendAction'}`, {
					count: String(actions),
				})
			: '';
	const spent = joinWithAnd([actionWords, ...(typeof other === 'string' ? [other] : other)]);
	const sacrifice = joinWithAnd(sacrificed);
	if (spent && sacrifice) {
		return localize(text.both, { spent, sacrificed: sacrifice });
	}
	if (sacrifice) return localize(text.sacrifices, { cost: sacrifice });
	return spent ? localize(text.spends, { cost: spent }) : '';
}
