import { chargeOnLightning } from '#utils/actor/chargedOnLightning.js';
import { fireEvent } from '#utils/lastsUntil/lastsUntilEvents.js';
import { requestSaves } from '#utils/saveRequest/saveRequests.js';

type Holder = Parameters<typeof requestSaves>[1] &
	Parameters<typeof chargeOnLightning>[0] &
	Parameters<typeof fireEvent>[1];

type DamageCard = NonNullable<Parameters<typeof requestSaves>[0]>;

export interface DamageTaken {
	/** The types of the damage that got through. */
	damageTypes?: readonly string[] | null;
	/** The card the damage came from. Its lines go there. */
	card?: DamageCard | null;
	/** The creature that dealt the damage. */
	sourceUuid?: string | null;
}

/**
 * What taking damage sets off, once for each time a creature takes damage: the end of "until they
 * take damage", the saves of Save on Event, and Charged from lightning. A change of HP by hand,
 * healing, a rest and Undo are not damage taken.
 */
export function tookDamage(holder: Holder | null | undefined, taken: DamageTaken = {}): void {
	if (!holder) return;
	const card = taken.card ?? null;
	const damageTypes = [...(taken.damageTypes ?? [])];
	void requestSaves(card, holder, 'takeDamage');
	void chargeOnLightning(holder, damageTypes, taken.sourceUuid ?? null, card?.id ?? null);
	fireEvent('takeDamage', holder, { damageTypes }, card as Parameters<typeof fireEvent>[3]);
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
