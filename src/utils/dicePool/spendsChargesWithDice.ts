interface DiceItemRule {
	type?: string;
	disabled?: boolean;
	costMode?: string;
	allowFree?: boolean;
	providesSpendFlow?: () => boolean;
}

interface DiceItemLike {
	rules?: { values(): Iterable<unknown> } | null;
	system?: unknown;
}

/** Rules that can act as soon as their item is used, before any dice are picked. */
const ACTS_ON_USE = new Set([
	'actionDelta',
	'freeAssess',
	'freeMove',
	'grantActivation',
	'holdOnTarget',
	'markTarget',
	'optionWindow',
	'tableRoll',
]);

/**
 * Whether the charges of this item are spent with the dice the player picks. A use that only
 * opens the dice picker does nothing until then, and the player can still cancel it. A charge
 * spend that the roll window asks about stays with the use, and so does the charge of an item
 * with a rule that acts on use.
 */
export function spendsChargesWithDice(item: DiceItemLike | null | undefined): boolean {
	const { activation } = (item?.system ?? {}) as { activation?: { effects?: unknown[] } };
	if ((activation?.effects?.length ?? 0) > 0) return false;

	const rules = ([...(item?.rules?.values() ?? [])] as DiceItemRule[]).filter(
		(rule) => !rule.disabled,
	);
	if (rules.some((rule) => ACTS_ON_USE.has(rule.type ?? ''))) return false;

	const askedOnUse = rules.some(
		(rule) => rule.type === 'chargeConsumer' && (rule.costMode === 'variable' || rule.allowFree),
	);
	return (
		!askedOnUse &&
		rules.some((rule) => rule.type === 'diceConsumer' && rule.providesSpendFlow?.() === true)
	);
}
