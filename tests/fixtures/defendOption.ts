/**
 * A defend option rule as the Defend window reads it: a Defend row with no cost beyond 1 charge
 * of no pool, on an item named after its id. `fields.bonus` is its armor bonus. `parentDocument`
 * adds to the item.
 */
export function defendOptionRule(
	fields: Record<string, unknown>,
	parentDocument: Record<string, unknown> = {},
) {
	return {
		id: String(fields.id),
		type: 'defendOption',
		label: String(fields.id),
		parentDocument: {
			uuid: `Item.${String(fields.id)}`,
			name: String(fields.id),
			getDomain: () => new Set(),
			...parentDocument,
		},
		way: 'withDefend',
		attackDelivery: 'any',
		outcome: 'none',
		reminder: '',
		attackerEffectId: '',
		wholeRound: false,
		withInterpose: false,
		alsoInterpose: false,
		useReroll: false,
		useItem: false,
		items: [],
		resolveInterposeRange: () => 0,
		optionCost: {
			chargePoolIdentifier: '',
			chargeCost: 1,
			manaCost: 0,
			woundCost: 0,
			actionCost: 0,
			heroicReaction: '',
		},
		appliesTo: () => true,
		resolveArmorBonus: () => Number(fields.bonus ?? 0),
		...fields,
	};
}
