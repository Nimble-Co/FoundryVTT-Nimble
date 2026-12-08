import type { UseCost } from '#types/useCost.d.ts';

/** The cost of a use: 1 charge of no pool, and nothing else, unless told. */
export function useCost(overrides: Partial<UseCost> = {}): UseCost {
	return {
		chargePoolIdentifier: '',
		chargeCost: 1,
		manaCost: 0,
		woundCost: 0,
		heroicReaction: '',
		...overrides,
	};
}
