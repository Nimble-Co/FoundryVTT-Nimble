import { chargeOnLightning } from '#utils/actor/chargedOnLightning.js';
import { fireEvent } from '#utils/lastsUntil/lastsUntilEvents.js';
import { requestSaves } from '#utils/saveRequest/saveRequests.js';

export interface DamageTaken {
	/** The types of the damage that got through. */
	damageTypes?: readonly string[] | null;
	/** The card the damage came from. Its lines go there. */
	card?: { id?: string | null } | null;
	/** The creature that dealt the damage. */
	sourceUuid?: string | null;
}

/**
 * What taking damage sets off, once for each time a creature takes damage: the end of "until they
 * take damage", the saves of Save on Event, and Charged from lightning. A change of HP by hand,
 * healing, a rest and Undo are not damage taken.
 */
export function tookDamage(holder: object | null | undefined, taken: DamageTaken = {}): void {
	if (!holder) return;
	const card = taken.card ?? null;
	const damageTypes = [...(taken.damageTypes ?? [])];
	void requestSaves(
		card as Parameters<typeof requestSaves>[0],
		holder as Parameters<typeof requestSaves>[1],
		'takeDamage',
	);
	void chargeOnLightning(
		holder as Parameters<typeof chargeOnLightning>[0],
		damageTypes,
		taken.sourceUuid ?? null,
		card?.id ?? null,
	);
	fireEvent('takeDamage', holder, { damageTypes }, card as Parameters<typeof fireEvent>[3]);
}

/**
 * Deals damage that is not from Apply Damage on a card, then what taking it sets off. Damage of 0
 * is nothing. It starts the HP write before its first await, so it can run in `withDamageCard`.
 */
export async function dealDamage(
	holder: { applyDamage?(amount: number): Promise<unknown> } | null | undefined,
	amount: number,
	taken: DamageTaken = {},
): Promise<void> {
	if (!holder?.applyDamage || !(amount > 0)) return;
	await holder.applyDamage(amount);
	tookDamage(holder, taken);
}

/** The types of the parts of the damage that got through. */
export function damageTypesOf(
	parts: readonly { damageType?: string | null; adjustedDamage: number }[],
): string[] {
	return [
		...new Set(
			parts.flatMap((part) =>
				part.damageType && part.adjustedDamage > 0 ? [part.damageType] : [],
			),
		),
	];
}
